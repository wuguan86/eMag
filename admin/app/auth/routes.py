from datetime import datetime, timezone
from hashlib import sha256
from uuid import uuid4
from collections.abc import Generator

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..audit import record_audit
from ..models import AuthSession, User
from ..timestamps import as_utc
from .security import issue_session, verify_password, verify_totp


router = APIRouter(prefix='/api/v1/admin/auth', tags=['管理端认证'])
bearer_scheme = HTTPBearer(auto_error=False)
COOKIE_NAME = 'emag_session'
CSRF_COOKIE = 'emag_csrf'


class AdminLoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    totp_code: str = Field(min_length=6, max_length=6, pattern=r'^\d{6}$')


class SessionResponse(BaseModel):
    access_token: str
    token_type: str = 'bearer'
    expires_at: datetime


class UserResponse(BaseModel):
    id: str
    role: str


def get_database_session(request: Request) -> Generator[Session, None, None]:
    session_factory: sessionmaker[Session] | None = getattr(request.app.state, 'session_factory', None)
    if session_factory is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, '管理服务尚未配置数据库。')
    with session_factory() as session:
        yield session


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: Session = Depends(get_database_session),
) -> User:
    bearer_token = credentials.credentials if credentials and credentials.scheme.lower() == 'bearer' else None
    token = bearer_token or request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, '请先登录。', headers={'WWW-Authenticate': 'Bearer'})
    if not bearer_token and request.method not in {'GET', 'HEAD', 'OPTIONS'} and request.cookies.get(COOKIE_NAME):
        csrf_cookie = request.cookies.get(CSRF_COOKIE, '')
        csrf_header = request.headers.get('x-csrf-token', '')
        origin = request.headers.get('origin', '')
        if not csrf_cookie or csrf_cookie != csrf_header or origin not in getattr(request.app.state, 'allowed_origins', ()):
            raise HTTPException(status.HTTP_403_FORBIDDEN, '安全校验失败，请刷新页面后重试。')
    token_hash = sha256(token.encode('ascii', errors='ignore')).hexdigest()
    auth_session = session.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash))
    now = datetime.now(timezone.utc)
    if auth_session is None or auth_session.revoked_at is not None or as_utc(auth_session.expires_at) <= now:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, '登录状态已失效，请重新登录。',
                            headers={'WWW-Authenticate': 'Bearer'})
    user = session.get(User, auth_session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, '账号不可用，请重新登录。',
                            headers={'WWW-Authenticate': 'Bearer'})
    auth_session.last_used_at = now
    session.commit()
    if not bearer_token:
        request.state.web_session_expires_at = as_utc(auth_session.expires_at)
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != 'admin':
        raise HTTPException(status.HTTP_403_FORBIDDEN, '当前账号无管理权限。')
    return user


@router.post('/login', response_model=SessionResponse)
def login(payload: AdminLoginRequest, request: Request,
          session: Session = Depends(get_database_session)) -> SessionResponse:
    user = session.scalar(select(User).where(User.username == payload.username, User.role == 'admin'))
    encryption_key = getattr(request.app.state, 'admin_mfa_encryption_key', '')
    valid = (user is not None and user.is_active and user.password_hash is not None
             and user.mfa_secret is not None and bool(encryption_key)
             and verify_password(user.password_hash, payload.password)
             and verify_totp(user.mfa_secret, encryption_key, payload.totp_code))
    if not valid:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, '账号、密码或动态验证码错误。')

    token, token_hash, expires_at = issue_session(user.id)
    session.add(AuthSession(id=str(uuid4()), user_id=user.id, token_hash=token_hash, expires_at=expires_at))
    session.commit()
    return SessionResponse(access_token=token, expires_at=expires_at)


@router.get('/me', response_model=UserResponse)
def current_session(user: User = Depends(require_admin)) -> UserResponse:
    return UserResponse(id=user.id, role=user.role)


@router.post('/logout', status_code=status.HTTP_204_NO_CONTENT)
def logout(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
           user: User = Depends(require_admin),
           session: Session = Depends(get_database_session)) -> None:
    if credentials is None:
        raise HTTPException(401, '请使用管理端会话退出。')
    token_hash = sha256(credentials.credentials.encode('ascii', errors='ignore')).hexdigest()
    auth_session = session.scalar(select(AuthSession).where(
        AuthSession.user_id == user.id, AuthSession.token_hash == token_hash,
        AuthSession.revoked_at.is_(None)))
    if auth_session is not None:
        record_audit(session, actor_user_id=user.id, action='session.logout', reason='用户主动退出',
                     before_value={'session_revoked': False},
                     after_value={'session_revoked': True, 'session_id': auth_session.id})
        auth_session.revoked_at = datetime.now(timezone.utc)
        session.commit()
