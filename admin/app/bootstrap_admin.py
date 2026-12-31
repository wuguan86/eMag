from getpass import getpass
import os
import sys
from uuid import uuid4

import pyotp
from sqlalchemy import select

from .auth.security import encrypt_mfa_secret, hash_password
from .database import create_database_engine, create_session_factory
from .models import User


def main() -> int:
    database_url = os.getenv('DATABASE_URL', '').strip()
    encryption_key = os.getenv('ADMIN_MFA_ENCRYPTION_KEY', '').strip()
    if not database_url or not encryption_key:
        print('请先配置 DATABASE_URL 和 ADMIN_MFA_ENCRYPTION_KEY。', file=sys.stderr)
        return 2

    username = input('管理员用户名: ').strip()
    password = getpass('管理员密码: ')
    confirmation = getpass('再次输入密码: ')
    if not username or len(username) > 64 or len(password) < 12 or password != confirmation:
        print('用户名无效，或密码少于 12 位、两次输入不一致。', file=sys.stderr)
        return 2

    engine = create_database_engine(database_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as session:
            if session.scalar(select(User.id).where(User.username == username)) is not None:
                print('该用户名已存在，未创建账号。', file=sys.stderr)
                return 1
            mfa_secret = pyotp.random_base32()
            session.add(User(id=str(uuid4()), role='admin', username=username,
                             password_hash=hash_password(password),
                             mfa_secret=encrypt_mfa_secret(mfa_secret, encryption_key), is_active=True))
            session.commit()
    finally:
        engine.dispose()

    account_uri = pyotp.TOTP(mfa_secret).provisioning_uri(name=username, issuer_name='eMAG 卖家工具箱')
    print('管理员已创建。请立即将以下 TOTP 设置链接导入认证器，随后从安全位置清除终端历史和记录。')
    print(account_uri)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
