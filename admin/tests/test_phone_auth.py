from uuid import uuid4
import re

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.auth import phone as phone_auth
from app.auth.security import hash_password, issue_session
from app.database import Base
from app.main import create_app
from app.models import AuthSession, SmsChallenge, User
from app.settings import Settings


def create_phone_client(tmp_path, monkeypatch):
    monkeypatch.setenv('AUTH_SECRET', 'test-auth-secret-that-is-at-least-32-bytes')
    monkeypatch.setenv('SMS_MOCK', 'false')
    codes: list[str] = []
    monkeypatch.setattr(phone_auth, '_send_sms', lambda _phone, code: codes.append(code))
    database_path = tmp_path / 'phone-auth.sqlite3'
    engine = create_engine(f'sqlite:///{database_path}')
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    settings = Settings('https://model.example/v1', 'test-model', 'model-test-key',
                        database_url=f'sqlite:///{database_path}', allowed_origins=('https://emag.example',))
    client = TestClient(create_app(settings), base_url='https://emag.example')
    client.__enter__()
    return client, factory, codes, engine


def test_register_consumes_single_purpose_code_and_creates_secure_web_session(tmp_path, monkeypatch):
    client, factory, codes, engine = create_phone_client(tmp_path, monkeypatch)
    try:
        challenge = client.post('/api/v1/auth/challenge', json={
            'phone': '+40 712 345 678', 'purpose': 'register',
        })
        assert challenge.status_code == 202
        assert challenge.json()['message'] == '如请求有效，验证码已发送。'
        with factory() as session:
            stored = session.scalar(select(SmsChallenge))
            assert stored.code_hash != codes[0]
            assert stored.purpose == 'register'

        response = client.post('/api/v1/auth/register', json={
            'phone': '+40712345678', 'code': codes[0], 'password': 'correct-horse-battery',
        })
        assert response.status_code == 200
        assert 'access_token' not in response.json()
        assert 'httponly' in response.headers['set-cookie'].lower()
        assert client.get('/api/v1/auth/me').json()['phone'] == '+40712345678'
        membership = client.get('/api/v1/membership/me')
        assert membership.status_code == 200
        assert membership.json()['memberships'] == []
        redeem_path = '/api/v1/membership/redeem'
        redeem_payload = {'code': 'missing-test-code', 'request_id': 'test-redeem-request'}
        assert client.post(redeem_path, json=redeem_payload).status_code == 403
        csrf = client.cookies.get('emag_csrf')
        assert client.post(redeem_path, json=redeem_payload, headers={
            'Origin': 'https://emag.example', 'X-CSRF-Token': csrf,
        }).status_code == 400
        assert client.post('/api/v1/auth/register', json={
            'phone': '+40712345678', 'code': codes[0], 'password': 'correct-horse-battery',
        }).status_code == 400
        blocked = client.delete('/api/v1/auth/account')
        assert blocked.status_code == 403
        deleted = client.delete('/api/v1/auth/account', headers={
            'Origin': 'https://emag.example', 'X-CSRF-Token': csrf,
        })
        assert deleted.status_code == 204
        assert client.cookies.get('emag_session') is None
        assert client.cookies.get('emag_csrf') is None
        with factory() as session:
            user = session.scalar(select(User).where(User.phone.is_(None), User.is_active.is_(False)))
            assert user is not None
            assert user.password_hash is None
            assert len(session.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()) == 0
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_account_details_upgrades_legacy_cookie_without_extending_session(tmp_path, monkeypatch):
    client, factory, _codes, engine = create_phone_client(tmp_path, monkeypatch)
    try:
        user_id = str(uuid4())
        token, token_hash, expires_at = issue_session(user_id)
        with factory() as session:
            session.add(User(id=user_id, role='member', phone='+40712345678'))
            session.add(AuthSession(id=str(uuid4()), user_id=user_id, token_hash=token_hash, expires_at=expires_at))
            session.commit()
        client.cookies.set('emag_session', token, domain='emag.example', path='/api/v1/auth')
        assert client.get('/api/v1/membership/me').status_code == 401

        response = client.get('/api/v1/auth/me')
        assert response.status_code == 200
        assert response.headers['cache-control'] == 'no-store'
        assert client.get('/api/v1/membership/me').status_code == 200
        [cookie] = [item for item in client.cookies.jar if item.name == 'emag_session']
        assert cookie.path == '/api/v1/'
        assert cookie.secure
        assert cookie.expires <= expires_at.timestamp() + 1
        [device] = client.get('/api/v1/auth/sessions').json()
        assert device['current'] is True
        assert device['last_used_at'].endswith(('+00:00', 'Z'))
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_password_reset_revokes_every_device_and_phone_formats_are_scoped(tmp_path, monkeypatch):
    client, factory, codes, engine = create_phone_client(tmp_path, monkeypatch)
    try:
        with factory() as session:
            user = User(id=str(uuid4()), role='member', phone='+40712345678', password_hash='old-hash')
            session.add(user)
            session.commit()
            user_id = user.id
        _first, first_hash, first_expiry = issue_session(user_id)
        _second, second_hash, second_expiry = issue_session(user_id)
        with factory() as session:
            session.add_all([
                AuthSession(id=str(uuid4()), user_id=user_id, token_hash=first_hash, expires_at=first_expiry),
                AuthSession(id=str(uuid4()), user_id=user_id, token_hash=second_hash, expires_at=second_expiry),
            ])
            session.commit()
        assert client.post('/api/v1/auth/challenge', json={
            'phone': '+40712345678', 'purpose': 'reset',
        }).status_code == 202
        reset = client.post('/api/v1/auth/password/reset', json={
            'phone': '+40712345678', 'code': codes[0], 'password': 'new-correct-horse',
        })
        assert reset.status_code == 204
        with factory() as session:
            assert session.scalar(select(User).where(User.id == user_id)).password_hash != 'old-hash'
            sessions = session.scalars(select(AuthSession).where(AuthSession.user_id == user_id)).all()
            assert all(item.revoked_at is not None for item in sessions)
        assert client.post('/api/v1/auth/challenge', json={
            'phone': '+441234567890', 'purpose': 'login',
        }).status_code == 422
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_password_and_sms_login_share_account_and_device_sessions_are_revocable(tmp_path, monkeypatch):
    client, factory, codes, engine = create_phone_client(tmp_path, monkeypatch)
    try:
        user_id = str(uuid4())
        with factory() as session:
            session.add(User(id=user_id, role='member', phone='+40712345678',
                             password_hash=hash_password('correct-horse-battery')))
            session.commit()
        password_login = client.post('/api/v1/auth/login/password', json={
            'phone': '+40712345678', 'password': 'correct-horse-battery',
            'client_type': 'extension', 'device_name': 'Chrome 扩展',
        })
        assert password_login.status_code == 200
        password_token = password_login.json()['access_token']
        with factory() as session:
            password_session = session.scalar(select(AuthSession).where(AuthSession.user_id == user_id))
            assert password_session.device_name == 'Chrome 扩展'
            assert password_session.client_type == 'extension'

        assert client.post('/api/v1/auth/challenge', json={
            'phone': '+40712345678', 'purpose': 'login',
        }).status_code == 202
        sms_login = client.post('/api/v1/auth/login/sms', json={
            'phone': '+40712345678', 'code': codes[0], 'client_type': 'extension',
            'device_name': 'Chrome 侧栏',
        })
        assert sms_login.status_code == 200
        sms_token = sms_login.json()['access_token']
        sessions = client.get('/api/v1/auth/sessions', headers={
            'Authorization': f'Bearer {sms_token}',
        }).json()
        assert len(sessions) == 2
        assert any(device['current'] for device in sessions)
        session_id = next(device['id'] for device in sessions if device['current'])
        assert client.delete(f'/api/v1/auth/sessions/{session_id}', headers={
            'Authorization': f'Bearer {password_token}',
        }).status_code == 204
        assert client.get('/api/v1/auth/me', headers={
            'Authorization': f'Bearer {sms_token}',
        }).status_code == 401
        assert client.get('/api/v1/auth/me', headers={
            'Authorization': f'Bearer {password_token}',
        }).status_code == 200
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_phone_normalization_accepts_only_v1_country_codes():
    assert phone_auth.normalize_phone('+86 138-0013-8000') == '+8613800138000'
    assert phone_auth.normalize_phone('(+36) 30-123-4567') == '+36301234567'


def test_aliyun_sms_request_uses_configured_template_and_disables_sdk_retries(monkeypatch):
    values = {
        'ALIYUN_ACCESS_KEY_ID': 'test-access-id',
        'ALIYUN_ACCESS_KEY_SECRET': 'test-access-secret',
        'ALIYUN_SMS_SIGN_NAME': '测试签名',
        'ALIYUN_SMS_TEMPLATE_CODE': 'SMS_TEST_CODE',
    }
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    calls = {}

    class FakeRequest:
        def __getattr__(self, name):
            if name.startswith('set_'):
                return lambda value: calls.update({name.removeprefix('set_'): value})
            raise AttributeError(name)

    class FakeClient:
        def __init__(self, access_key, secret, region, **options):
            calls.update({'access_key': access_key, 'secret': secret, 'region': region, **options})

        def do_action_with_exception(self, request):
            return b'{"Code":"OK"}'

    monkeypatch.setattr(phone_auth, 'AcsClient', FakeClient)
    monkeypatch.setattr(phone_auth, 'SendSmsRequest', FakeRequest)
    phone_auth._send_sms('+40712345678', '123456')
    assert calls['PhoneNumbers'] == '+40712345678'
    assert calls['SignName'] == '测试签名'
    assert calls['TemplateCode'] == 'SMS_TEST_CODE'
    assert calls['TemplateParam'] == '{"code":"123456"}'
    assert calls['auto_retry'] is False
    assert calls['connect_timeout'] == 3
    assert calls['timeout'] == 5


def test_sms_mock_logs_code_returns_200_and_supports_registration(tmp_path, monkeypatch, capsys):
    client, _factory, codes, engine = create_phone_client(tmp_path, monkeypatch)
    monkeypatch.setenv('SMS_MOCK', 'true')
    try:
        response = client.post('/api/v1/auth/challenge', json={
            'phone': '+8613800138000', 'purpose': 'register',
        })
        assert response.status_code == 200
        assert response.json() == {'message': '如请求有效，验证码已发送。'}
        assert codes == []
        log_output = capsys.readouterr().out
        match = re.search(r'验证码 (\d{6})', log_output)
        assert match is not None
        code = match.group(1)
        assert len(code) == 6 and code.isdigit()
        assert code not in response.text

        registered = client.post('/api/v1/auth/register', json={
            'phone': '+8613800138000', 'code': code, 'password': 'correct-horse-battery',
        })
        assert registered.status_code == 200
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_invalid_sms_mock_setting_fails_without_sending(tmp_path, monkeypatch):
    client, factory, codes, engine = create_phone_client(tmp_path, monkeypatch)
    monkeypatch.setenv('SMS_MOCK', 'enabled')
    try:
        response = client.post('/api/v1/auth/challenge', json={
            'phone': '+8613800138000', 'purpose': 'register',
        })
        assert response.status_code == 503
        assert codes == []
        with factory() as session:
            assert session.scalar(select(SmsChallenge)) is None
    finally:
        client.__exit__(None, None, None)
        engine.dispose()
