from datetime import datetime, timedelta, timezone
from hashlib import sha256
import secrets
from uuid import uuid4

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken


password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except (InvalidHashError, VerificationError, VerifyMismatchError):
        return False


def encrypt_mfa_secret(secret: str, encryption_key: str) -> str:
    return Fernet(encryption_key.encode('ascii')).encrypt(secret.encode('ascii')).decode('ascii')


def decrypt_mfa_secret(encrypted_secret: str, encryption_key: str) -> str:
    try:
        return Fernet(encryption_key.encode('ascii')).decrypt(encrypted_secret.encode('ascii')).decode('ascii')
    except (InvalidToken, ValueError, UnicodeError) as error:
        raise RuntimeError('管理端 MFA 密钥无法解密，请检查 ADMIN_MFA_ENCRYPTION_KEY。') from error


def verify_totp(encrypted_secret: str, encryption_key: str, code: str) -> bool:
    if len(code) != 6 or not code.isdigit():
        return False
    return pyotp.TOTP(decrypt_mfa_secret(encrypted_secret, encryption_key)).verify(code, valid_window=1)


def issue_session(user_id: str, expires_in_hours: int = 12) -> tuple[str, str, datetime]:
    token = secrets.token_urlsafe(32)
    token_hash = sha256(token.encode('ascii')).hexdigest()
    session_id = str(uuid4())
    expires_at = datetime.now(timezone.utc) + timedelta(hours=expires_in_hours)
    return token, token_hash, expires_at
