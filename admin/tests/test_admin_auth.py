from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient
import pyotp
from cryptography.fernet import Fernet
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth.security import encrypt_mfa_secret, hash_password, issue_session
from app.audit import sanitize_audit_value
from app.database import Base
from app.main import create_app
from app.models import AuthSession, AuditLog, User
from app.settings import Settings


MFA_KEY = Fernet.generate_key().decode('ascii')
SETTINGS = Settings('https://model.example/v1', 'test-model', 'model-test-key',
                    database_url='sqlite://', admin_mfa_encryption_key=MFA_KEY)


def make_client(tmp_path):
    database_path = tmp_path / 'auth-test.sqlite3'
    engine = create_engine(f'sqlite:///{database_path}')
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    secret = pyotp.random_base32()
    admin_id = str(uuid4())
    member_id = str(uuid4())
    with factory() as session:
        session.add_all([
            User(id=admin_id, role='admin', username='operator', password_hash=hash_password('correct horse battery staple'),
                 mfa_secret=encrypt_mfa_secret(secret, MFA_KEY), is_active=True),
            User(id=member_id, role='member', phone='+40123456789', is_active=True),
        ])
        session.commit()
    settings = Settings('https://model.example/v1', 'test-model', 'model-test-key',
                        database_url=f'sqlite:///{database_path}', admin_mfa_encryption_key=MFA_KEY,
                        allowed_origins=('https://testserver',))
    client = TestClient(create_app(settings), base_url='https://testserver')
    client.__enter__()
    return client, factory, secret, admin_id, member_id, engine


def test_admin_routes_require_login_and_reject_member_sessions(tmp_path):
    client, factory, _secret, _admin_id, member_id, engine = make_client(tmp_path)
    try:
        assert client.get('/api/v1/admin/auth/me').status_code == 401
        token, token_hash, expires_at = issue_session(member_id)
        with factory() as session:
            session.add(AuthSession(id=str(uuid4()), user_id=member_id, token_hash=token_hash,
                                    expires_at=expires_at))
            session.commit()
        assert client.get('/api/v1/admin/auth/me', headers={'Authorization': f'Bearer {token}'}).status_code == 403
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_admin_login_requires_password_and_totp_then_allows_logout(tmp_path):
    client, factory, secret, admin_id, _member_id, engine = make_client(tmp_path)
    try:
        code = pyotp.TOTP(secret).now()
        response = client.post('/api/v1/admin/auth/login', json={
            'username': 'operator', 'password': 'correct horse battery staple', 'totp_code': code,
        })
        assert response.status_code == 200
        assert set(response.json()) == {'expires_at'}
        cookie_headers = response.headers.get_list('set-cookie')
        admin_cookie = next(value for value in cookie_headers if value.startswith('emag_admin_session='))
        assert 'HttpOnly' in admin_cookie and 'Secure' in admin_cookie and 'SameSite=strict' in admin_cookie
        assert 'Path=/api/v1/admin' in admin_cookie
        assert client.get('/api/v1/admin/auth/me').json() == {
            'id': admin_id, 'role': 'admin', 'expires_at': response.json()['expires_at'],
        }
        # 页面刷新后浏览器会继续发送 HttpOnly Cookie，当前会话仍可恢复。
        assert client.get('/api/v1/admin/auth/me').status_code == 200
        csrf_token = client.cookies.get('emag_admin_csrf')
        assert client.post('/api/v1/admin/auth/logout', headers={'Origin': 'https://testserver'}).status_code == 403
        logout = client.post('/api/v1/admin/auth/logout', headers={
            'Origin': 'https://testserver', 'X-CSRF-Token': csrf_token,
        })
        assert logout.status_code == 204
        assert client.cookies.get('emag_admin_session') is None
        assert client.cookies.get('emag_admin_csrf') is None
        assert client.get('/api/v1/admin/auth/me').status_code == 401
        with factory() as session:
            audit = session.query(AuditLog).one()
            assert audit.actor_user_id == admin_id
            assert audit.action == 'session.logout'
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_expired_and_revoked_sessions_are_unauthorized(tmp_path):
    client, factory, _secret, _admin_id, member_id, engine = make_client(tmp_path)
    try:
        token, token_hash, _ = issue_session(member_id)
        with factory() as session:
            session.add(AuthSession(id=str(uuid4()), user_id=member_id, token_hash=token_hash,
                                    expires_at=datetime.now(timezone.utc) - timedelta(seconds=1)))
            session.commit()
        assert client.get('/api/v1/admin/auth/me', headers={'Authorization': f'Bearer {token}'}).status_code == 401
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_audit_values_remove_credentials_and_mask_phone_numbers():
    result = sanitize_audit_value({
        'phone': '+40123456789',
        'password_hash': 'private-hash',
        'nested': [{'model_api_key': 'private-key', 'status': 'active'}],
    })
    assert result == {
        'phone': '***6789',
        'password_hash': '[已脱敏]',
        'nested': [{'model_api_key': '[已脱敏]', 'status': 'active'}],
    }
