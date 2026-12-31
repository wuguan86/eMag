import os
from dataclasses import dataclass, field
from urllib.parse import urlsplit

from cryptography.fernet import Fernet


@dataclass(frozen=True)
class Settings:
    model_base_url: str
    model_name: str
    model_api_key: str = field(repr=False)
    model_enable_thinking: bool | None = None
    translation_model_name: str = 'qwen-mt-flash'
    database_url: str | None = field(default=None, repr=False)
    admin_mfa_encryption_key: str = field(default='', repr=False)
    allowed_origins: tuple[str, ...] = ()

    @classmethod
    def from_environment(cls) -> 'Settings':
        keys = ('LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY')
        values = {key: os.getenv(key, '').strip() for key in keys}
        missing = [key for key in keys if not values[key]]
        if missing:
            raise RuntimeError(f'缺少服务环境变量 {"、".join(missing)}。')
        try:
            url = urlsplit(values['LLM_BASE_URL'])
            valid_url = (url.scheme in {'http', 'https'} and url.hostname and not url.username
                         and url.password is None and not url.query and not url.fragment)
        except ValueError:
            valid_url = False
        if not valid_url:
            raise RuntimeError('LLM_BASE_URL 必须为模型 API 的 HTTP 或 HTTPS 基础地址。')
        thinking_option = os.getenv('LLM_ENABLE_THINKING', '').strip().lower()
        if thinking_option not in {'', 'true', 'false'}:
            raise RuntimeError('LLM_ENABLE_THINKING 必须填写 true 或 false，也可以留空。')
        translation_model = os.getenv('LLM_TRANSLATION_MODEL', 'qwen-mt-flash').strip()
        if not translation_model:
            raise RuntimeError('LLM_TRANSLATION_MODEL 不能为空。')
        database_url = os.getenv('DATABASE_URL', '').strip() or None
        mfa_key = os.getenv('ADMIN_MFA_ENCRYPTION_KEY', '').strip()
        if database_url and not mfa_key:
            raise RuntimeError('配置 DATABASE_URL 后必须设置 ADMIN_MFA_ENCRYPTION_KEY。')
        if mfa_key:
            try:
                Fernet(mfa_key.encode('ascii'))
            except (ValueError, UnicodeError) as error:
                raise RuntimeError('ADMIN_MFA_ENCRYPTION_KEY 必须是有效的 Fernet 密钥。') from error
        origins = tuple(origin.strip().rstrip('/') for origin in os.getenv('CORS_ALLOWED_ORIGINS', '').split(',')
                        if origin.strip())
        for origin in origins:
            parsed = urlsplit(origin)
            if (parsed.scheme not in {'https', 'http', 'chrome-extension'} or not parsed.netloc or parsed.path
                    or parsed.query or parsed.fragment or parsed.username or parsed.password):
                raise RuntimeError('CORS_ALLOWED_ORIGINS 只能填写完整来源地址，多个地址用逗号分隔。')
        return cls(*(values[key] for key in keys),
                   model_enable_thinking=thinking_option == 'true' if thinking_option else None,
                   translation_model_name=translation_model, database_url=database_url,
                   admin_mfa_encryption_key=mfa_key, allowed_origins=origins)
