import re
from datetime import datetime
from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session

from .models import AuditLog
from .timestamps import as_utc


SENSITIVE_FIELDS = ('password', 'token', 'secret', 'api_key', 'authorization', 'request_body', '验证码')


def sanitize_audit_value(value: Any) -> Any:
    if isinstance(value, dict):
        sanitized = {}
        for key, item in value.items():
            normalized_key = str(key).lower()
            if any(field in normalized_key for field in SENSITIVE_FIELDS):
                sanitized[str(key)] = '[已脱敏]'
            elif 'phone' in normalized_key or '手机号' in normalized_key:
                digits = ''.join(character for character in str(item) if character.isdigit())
                sanitized[str(key)] = f'***{digits[-4:]}' if len(digits) >= 4 else '[已脱敏]'
            else:
                sanitized[str(key)] = sanitize_audit_value(item)
        return sanitized
    if isinstance(value, list):
        return [sanitize_audit_value(item) for item in value]
    if isinstance(value, datetime):
        return as_utc(value).isoformat()
    return value


def record_audit(session: Session, *, actor_user_id: str, action: str, reason: str,
                 before_value: dict | None = None, after_value: dict | None = None) -> None:
    if not reason.strip():
        raise ValueError('敏感操作必须填写原因。')
    safe_reason = re.sub(r'(?<!\d)\+?\d[\d -]{6,}\d(?!\d)', '[手机号已脱敏]', reason.strip())
    session.add(AuditLog(id=str(uuid4()), actor_user_id=actor_user_id, action=action,
                         reason=safe_reason[:500], before_value=sanitize_audit_value(before_value),
                         after_value=sanitize_audit_value(after_value)))
