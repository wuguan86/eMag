from datetime import datetime, timedelta, timezone
from hashlib import sha256
import hmac
import ipaddress
import json
from math import ceil
import os
import re
import secrets
from uuid import uuid4

from aliyunsdkcore.client import AcsClient
from aliyunsdkdysmsapi.request.v20170525.SendSmsRequest import SendSmsRequest
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..audit import record_audit
from ..models import AuthSession, SmsChallenge, User
from ..timestamps import as_utc
from .routes import COOKIE_NAME, CSRF_COOKIE, get_current_user, get_database_session
from .security import hash_password, issue_session, verify_password


router = APIRouter(prefix='/api/v1/auth', tags=['手机号账号'])
PURPOSES = {'register', 'login', 'reset'}
PHONE_PATTERN = re.compile(r'^\+(86\d{11}|40\d{9}|359\d{8,9}|36\d{8,9})$')
SESSION_COOKIE_PATH = '/api/v1/'
LEGACY_SESSION_COOKIE_PATH = '/api/v1/auth'


def _source_address(request: Request) -> str:
    forwarded = request.headers.get('x-real-ip', '').strip()
    try:
        return str(ipaddress.ip_address(forwarded))
    except ValueError:
        return request.client.host if request.client else 'unknown'


def normalize_phone(value: str) -> str:
    normalized = re.sub(r'[\s()-]', '', value)
    if not PHONE_PATTERN.fullmatch(normalized):
        raise HTTPException(422, '支持 +86、+40、+359、+36 国际格式手机号，中国大陆默认使用 +86。')
    return normalized


def _secret() -> bytes:
    value = os.getenv('AUTH_SECRET', '')
    if len(value) < 32:
        raise HTTPException(503, '账号服务尚未完成安全配置。')
    return value.encode()


def _digest(value: str) -> str:
    return hmac.new(_secret(), value.encode(), 'sha256').hexdigest()


def _sms_mock_enabled() -> bool:
    value = os.getenv('SMS_MOCK', 'false').strip().lower()
    if value not in {'true', 'false'}:
        raise HTTPException(503, '短信模拟配置无效，请设置为 true 或 false。')
    return value == 'true'


def _send_sms(phone: str, code: str) -> None:
    access_key, access_secret, sign_name, template_code = (os.getenv(key, '').strip() for key in
        ('ALIYUN_ACCESS_KEY_ID', 'ALIYUN_ACCESS_KEY_SECRET', 'ALIYUN_SMS_SIGN_NAME', 'ALIYUN_SMS_TEMPLATE_CODE'))
    if not access_key or not access_secret or not sign_name or not template_code:
        raise HTTPException(503, '短信服务暂不可用，请稍后重试。')
    try:
        client = AcsClient(access_key, access_secret, 'cn-hangzhou', auto_retry=False,
                           connect_timeout=3, timeout=5)
        request = SendSmsRequest()
        request.set_accept_format('json')
        request.set_PhoneNumbers(phone)
        request.set_SignName(sign_name)
        request.set_TemplateCode(template_code)
        request.set_TemplateParam(f'{{"code":"{code}"}}')
        result = json.loads(client.do_action_with_exception(request))
        if result.get('Code') != 'OK':
            raise RuntimeError('短信供应商未确认发送。')
    except Exception:
        raise HTTPException(503, '短信发送暂未确认，请等待后重试。') from None


def _issue_challenge(session: Session, phone: str, purpose: str, source: str) -> bool:
    mock_enabled = _sms_mock_enabled()
    now = datetime.now(timezone.utc)
    recent = session.scalar(select(SmsChallenge.id).where(
        SmsChallenge.phone == phone, SmsChallenge.purpose == purpose,
        SmsChallenge.created_at >= now - timedelta(seconds=60)))
    source_count = session.scalar(select(func.count()).select_from(SmsChallenge).where(
        SmsChallenge.source_hash == _digest(source), SmsChallenge.created_at >= now - timedelta(hours=1))) or 0
    daily_count = session.scalar(select(func.count()).select_from(SmsChallenge).where(
        SmsChallenge.created_at >= now - timedelta(days=1))) or 0
    try:
        daily_limit = int(os.getenv('SMS_DAILY_LIMIT', '100'))
    except ValueError:
        raise HTTPException(503, '短信服务预算配置无效。') from None
    if not 1 <= daily_limit <= 100_000:
        raise HTTPException(503, '短信服务预算配置无效。')
    if recent or source_count >= 10:
        raise HTTPException(429, '请求过于频繁，请 60 秒后重试。')
    if daily_count >= daily_limit:
        raise HTTPException(429, '今日短信额度已用完，请明天再试。')
    code = f'{secrets.randbelow(1_000_000):06d}'
    challenge = SmsChallenge(id=str(uuid4()), phone=phone, purpose=purpose,
                             code_hash=_digest(f'{phone}:{purpose}:{code}'), source_hash=_digest(source),
                             expires_at=now + timedelta(minutes=5), attempts=0, delivery_status='pending')
    session.add(challenge)
    session.commit()
    if mock_enabled:
        print(f'短信模拟模式，验证码 {code}，用途 {purpose}，本次未发送真实短信。', flush=True)
    else:
        try:
            _send_sms(phone, code)
        except HTTPException:
            session.query(SmsChallenge).filter(SmsChallenge.id == challenge.id).update(
                {'delivery_status': 'failed'})
            session.commit()
            raise
    session.query(SmsChallenge).filter(SmsChallenge.id == challenge.id).update(
        {'delivery_status': 'sent'})
    session.commit()
    return mock_enabled


def _consume(session: Session, phone: str, purpose: str, code: str) -> None:
    now = datetime.now(timezone.utc)
    challenge = session.scalar(select(SmsChallenge).where(
        SmsChallenge.phone == phone, SmsChallenge.purpose == purpose,
        SmsChallenge.delivery_status == 'sent', SmsChallenge.consumed_at.is_(None),
        SmsChallenge.expires_at > now).order_by(SmsChallenge.created_at.desc()).with_for_update())
    if challenge is None or challenge.attempts >= 5:
        raise HTTPException(400, '验证码无效或已过期，请重新获取。')
    challenge.attempts += 1
    expected = _digest(f'{phone}:{purpose}:{code}')
    if not hmac.compare_digest(challenge.code_hash, expected):
        session.commit()
        raise HTTPException(400, '验证码无效或已过期，请重新获取。')
    challenge.consumed_at = now
    session.flush()


class ChallengeRequest(BaseModel):
    phone: str = Field(min_length=5, max_length=32)
    purpose: str


class RegisterRequest(BaseModel):
    phone: str = Field(min_length=5, max_length=32)
    code: str = Field(pattern=r'^\d{6}$')
    password: str = Field(min_length=10, max_length=128)
    device_name: str = Field(default='官网浏览器', max_length=120)


class LoginRequest(BaseModel):
    phone: str = Field(min_length=5, max_length=32)
    password: str = Field(min_length=1, max_length=128)
    device_name: str = Field(default='官网浏览器', max_length=120)
    client_type: str = Field(default='web', pattern=r'^(web|extension)$')


class SmsLoginRequest(BaseModel):
    phone: str
    code: str = Field(pattern=r'^\d{6}$')
    device_name: str = Field(default='官网浏览器', max_length=120)
    client_type: str = Field(default='web', pattern=r'^(web|extension)$')


class ResetRequest(BaseModel):
    phone: str
    code: str = Field(pattern=r'^\d{6}$')
    password: str = Field(min_length=10, max_length=128)


class SessionResult(BaseModel):
    access_token: str | None = None
    expires_at: datetime


class AccountResult(BaseModel):
    id: str
    phone: str
    created_at: datetime


def _start_session(session: Session, user: User, device_name: str, client_type: str) -> tuple[str, datetime]:
    token, token_hash, expires_at = issue_session(user.id)
    session.add(AuthSession(id=str(uuid4()), user_id=user.id, token_hash=token_hash,
                            expires_at=expires_at, device_name=device_name.strip() or client_type,
                            client_type=client_type))
    session.commit()
    return token, expires_at


@router.post('/challenge', status_code=202)
def request_challenge(payload: ChallengeRequest, request: Request,
                      session: Session = Depends(get_database_session)) -> Response:
    if payload.purpose not in PURPOSES:
        raise HTTPException(422, '验证码用途无效。')
    phone = normalize_phone(payload.phone)
    mock_enabled = _issue_challenge(session, phone, payload.purpose, _source_address(request))
    return Response(
        content='{"message":"如请求有效，验证码已发送。"}',
        status_code=200 if mock_enabled else 202,
        media_type='application/json',
    )


@router.post('/register', response_model=SessionResult, response_model_exclude_none=True)
def register(payload: RegisterRequest, response: Response,
             session: Session = Depends(get_database_session)) -> SessionResult:
    phone = normalize_phone(payload.phone)
    _consume(session, phone, 'register', payload.code)
    user = User(id=str(uuid4()), role='member', phone=phone, password_hash=hash_password(payload.password))
    session.add(user)
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, '该手机号已注册，请登录或重置密码。') from None
    token, expires_at = _start_session(session, user, payload.device_name, 'web')
    _set_web_cookies(response, token)
    return SessionResult(expires_at=expires_at)


@router.post('/login/password', response_model=SessionResult)
def password_login(payload: LoginRequest, response: Response,
                   session: Session = Depends(get_database_session)) -> SessionResult:
    phone = normalize_phone(payload.phone)
    user = session.scalar(select(User).where(User.phone == phone, User.role == 'member', User.is_active.is_(True)))
    if user is None or not user.password_hash or not verify_password(user.password_hash, payload.password):
        raise HTTPException(401, '手机号或密码错误。')
    # 验证密码后锁定账号，和停用、重置、删除账号串行，避免发放事后复活的会话。
    verified_hash = user.password_hash
    user = session.scalar(select(User).where(User.id == user.id, User.is_active.is_(True))
                          .with_for_update().execution_options(populate_existing=True))
    if user is None or user.password_hash != verified_hash:
        raise HTTPException(401, '手机号或密码错误。')
    token, expires_at = _start_session(session, user, payload.device_name, payload.client_type)
    if payload.client_type == 'web':
        _set_web_cookies(response, token)
    return SessionResult(access_token=token if payload.client_type == 'extension' else None,
                         expires_at=expires_at)


@router.post('/login/sms', response_model=SessionResult)
def sms_login(payload: SmsLoginRequest, response: Response,
              session: Session = Depends(get_database_session)) -> SessionResult:
    phone = normalize_phone(payload.phone)
    _consume(session, phone, 'login', payload.code)
    user = session.scalar(select(User).where(User.phone == phone, User.role == 'member', User.is_active.is_(True))
                          .with_for_update())
    if user is None:
        session.commit()
        raise HTTPException(401, '手机号或验证码错误。')
    token, expires_at = _start_session(session, user, payload.device_name, payload.client_type)
    if payload.client_type == 'web':
        _set_web_cookies(response, token)
    return SessionResult(access_token=token if payload.client_type == 'extension' else None,
                         expires_at=expires_at)


def _set_session_cookie(response: Response, token: str, max_age: int) -> None:
    # 清除旧路径的 Cookie，避免认证接口优先读取旧会话。
    response.delete_cookie(COOKIE_NAME, path=LEGACY_SESSION_COOKIE_PATH,
                           secure=True, httponly=True, samesite='strict')
    response.set_cookie(COOKIE_NAME, token, max_age=max_age, httponly=True, secure=True,
                        samesite='strict', path=SESSION_COOKIE_PATH)


def _set_web_cookies(response: Response, token: str) -> None:
    _set_session_cookie(response, token, max_age=43200)
    response.set_cookie(CSRF_COOKIE, secrets.token_urlsafe(24), max_age=43200, httponly=False,
                        secure=True, samesite='strict', path='/')


def _clear_web_cookies(response: Response) -> None:
    for path in (SESSION_COOKIE_PATH, LEGACY_SESSION_COOKIE_PATH):
        response.delete_cookie(COOKIE_NAME, path=path, secure=True, httponly=True, samesite='strict')
    response.delete_cookie(CSRF_COOKIE, path='/', secure=True, samesite='strict')


@router.post('/password/reset', status_code=204)
def reset_password(payload: ResetRequest, session: Session = Depends(get_database_session)) -> None:
    phone = normalize_phone(payload.phone)
    _consume(session, phone, 'reset', payload.code)
    user = session.scalar(select(User).where(User.phone == phone, User.role == 'member').with_for_update())
    if user is not None:
        user.password_hash = hash_password(payload.password)
        session.query(AuthSession).filter(AuthSession.user_id == user.id,
                                          AuthSession.revoked_at.is_(None)).update(
            {'revoked_at': datetime.now(timezone.utc)})
    session.commit()


@router.get('/sessions')
def list_sessions(request: Request, user: User = Depends(get_current_user),
                  session: Session = Depends(get_database_session)) -> list[dict[str, object]]:
    return [{'id': item.id, 'device_name': item.device_name, 'client_type': item.client_type,
             'created_at': as_utc(item.created_at), 'last_used_at': as_utc(item.last_used_at),
             'current': _token_hash(request) == item.token_hash}
            for item in session.scalars(select(AuthSession).where(
                AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > datetime.now(timezone.utc))).all()]


@router.get('/me', response_model=AccountResult)
def account_details(request: Request, response: Response,
                    user: User = Depends(get_current_user)) -> AccountResult:
    response.headers['Cache-Control'] = 'no-store'
    expires_at = getattr(request.state, 'web_session_expires_at', None)
    if expires_at is not None:
        # 旧 Cookie 只能通过认证路径收到，沿用原会话及到期时间扩展路径。
        remaining = ceil((expires_at - datetime.now(timezone.utc)).total_seconds())
        _set_session_cookie(response, request.cookies[COOKIE_NAME], max_age=max(0, remaining))
    return AccountResult(id=user.id, phone=user.phone or '', created_at=as_utc(user.created_at))


def _token_hash(request: Request) -> str:
    from hashlib import sha256
    token = request.headers.get('authorization', '').removeprefix('Bearer ').strip()
    if not token:
        token = request.cookies.get(COOKIE_NAME, '')
    return sha256(token.encode('ascii', errors='ignore')).hexdigest()


@router.delete('/sessions/{session_id}', status_code=204)
def revoke_session(session_id: str, user: User = Depends(get_current_user),
                   session: Session = Depends(get_database_session)) -> None:
    auth_session = session.scalar(select(AuthSession).where(AuthSession.id == session_id,
                                                             AuthSession.user_id == user.id,
                                                             AuthSession.revoked_at.is_(None)))
    if auth_session:
        record_audit(session, actor_user_id=user.id, action='session.revoke', reason='用户撤销指定设备会话',
                     before_value={'session_active': True}, after_value={'session_active': False})
        auth_session.revoked_at = datetime.now(timezone.utc)
        session.commit()


@router.delete('/sessions', status_code=204)
def revoke_all(user: User = Depends(get_current_user),
               session: Session = Depends(get_database_session)) -> None:
    record_audit(session, actor_user_id=user.id, action='session.revoke_all', reason='用户撤销全部设备会话',
                 before_value={'all_sessions_active': True}, after_value={'all_sessions_active': False})
    session.query(AuthSession).filter(AuthSession.user_id == user.id,
                                      AuthSession.revoked_at.is_(None)).update(
        {'revoked_at': datetime.now(timezone.utc)})
    session.commit()


@router.post('/logout', status_code=204)
def logout(request: Request, response: Response, user: User = Depends(get_current_user),
           session: Session = Depends(get_database_session)) -> None:
    record_audit(session, actor_user_id=user.id, action='session.logout', reason='用户主动退出当前设备',
                 before_value={'session_active': True}, after_value={'session_active': False})
    session.query(AuthSession).filter(AuthSession.token_hash == _token_hash(request),
                                      AuthSession.user_id == user.id,
                                      AuthSession.revoked_at.is_(None)).update(
        {'revoked_at': datetime.now(timezone.utc)})
    session.commit()
    _clear_web_cookies(response)


@router.delete('/account', status_code=204)
def delete_account(request: Request, response: Response, user: User = Depends(get_current_user),
                   session: Session = Depends(get_database_session)) -> None:
    user = session.scalar(select(User).where(User.id == user.id).with_for_update()
                          .execution_options(populate_existing=True))
    record_audit(session, actor_user_id=user.id, action='account.deleted', reason='用户主动删除账号',
                 before_value={'account_active': user.is_active}, after_value={'account_active': False})
    session.query(AuthSession).filter(AuthSession.user_id == user.id).delete()
    user.phone = None
    user.username = None
    user.password_hash = None
    user.is_active = False
    session.commit()
    _clear_web_cookies(response)

