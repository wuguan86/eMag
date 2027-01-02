from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .admin_inputs import AuditedRequest
from .audit import mask_phone, record_audit
from .auth.phone import normalize_phone
from .auth.routes import get_database_session, require_admin
from .memberships.routes import utc_now
from .models import AuthSession, Membership, User
from .timestamps import as_utc


router = APIRouter(prefix='/api/v1/admin/users', tags=['运营用户管理'])


class UserLookup(BaseModel):
    by: Literal['phone', 'id']
    value: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=36)]


class AccountChange(AuditedRequest):
    active: bool


class SessionChange(AuditedRequest):
    session_id: Annotated[str, StringConstraints(min_length=1, max_length=36)] | None = None


def member_by_id(session: Session, user_id: str, *, lock: bool = False) -> User:
    query = select(User).where(User.id == user_id, User.role == 'member')
    member = session.scalar(query.with_for_update() if lock else query)
    if member is None:
        raise HTTPException(404, '未找到卖家账号。')
    return member


def account_status(user: User) -> str:
    if user.is_active:
        return 'active'
    return 'disabled' if user.phone else 'deleted'


@router.post('/lookup')
def lookup_user(payload: UserLookup, _admin: User = Depends(require_admin),
                session: Session = Depends(get_database_session)) -> dict:
    field = User.phone if payload.by == 'phone' else User.id
    value = normalize_phone(payload.value) if payload.by == 'phone' else payload.value
    member = session.scalar(select(User).where(User.role == 'member', field == value))
    if member is None:
        raise HTTPException(404, '未找到卖家账号。')
    now = utc_now()
    current_expiry = session.scalar(select(Membership.expires_at).where(
        Membership.user_id == member.id, Membership.status == 'active',
        Membership.starts_at <= now, Membership.expires_at > now,
    ).order_by(Membership.expires_at.desc()).limit(1))
    return {'id': member.id, 'masked_phone': mask_phone(member.phone) if member.phone else None,
            'status': account_status(member), 'membership_status': 'active' if current_expiry else 'inactive',
            'membership_expires_at': as_utc(current_expiry) if current_expiry else None}


def active_sessions(user_id: str, now: datetime):
    return (AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now)


@router.get('/{user_id}/sessions')
def list_sessions(user_id: str, page: int = Query(1, ge=1, le=1000),
                  _admin: User = Depends(require_admin), session: Session = Depends(get_database_session)) -> dict:
    member_by_id(session, user_id)
    items = session.scalars(select(AuthSession).where(*active_sessions(user_id, utc_now()))
        .order_by(AuthSession.last_used_at.desc(), AuthSession.id.desc()).offset((page - 1) * 20).limit(21)).all()
    # 设备名称由卖家自由填写，运营端仅显示用于排查的受控设备类型与时间。
    return {'items': [{'id': item.id, 'client_type': item.client_type,
                       'created_at': as_utc(item.created_at), 'last_used_at': as_utc(item.last_used_at),
                       'expires_at': as_utc(item.expires_at)} for item in items[:20]],
            'has_more': page < 1000 and len(items) > 20}


@router.post('/{user_id}/status')
def change_status(user_id: str, payload: AccountChange, admin: User = Depends(require_admin),
                  session: Session = Depends(get_database_session)) -> dict:
    member = member_by_id(session, user_id, lock=True)
    previous = account_status(member)
    if previous == 'deleted':
        raise HTTPException(409, '已删除的账号不能停用或恢复。')
    if member.is_active == payload.active:
        return {'status': previous, 'revoked_count': 0}
    member.is_active = payload.active
    count = 0
    if not payload.active:
        now = utc_now()
        count = session.execute(update(AuthSession).where(*active_sessions(user_id, now))
                                .values(revoked_at=now)).rowcount
    status = account_status(member)
    record_audit(session, actor_user_id=admin.id, action=f'account.{"restore" if payload.active else "disable"}',
                 reason=payload.reason, before_value={'status': previous},
                 after_value={'user_id': user_id, 'status': status, 'revoked_count': count})
    session.commit()
    return {'status': status, 'revoked_count': count}


@router.post('/{user_id}/sessions/revoke')
def revoke_sessions(user_id: str, payload: SessionChange, admin: User = Depends(require_admin),
                    session: Session = Depends(get_database_session)) -> dict:
    member_by_id(session, user_id, lock=True)
    now = utc_now()
    query = update(AuthSession).where(*active_sessions(user_id, now))
    if payload.session_id is not None:
        query = query.where(AuthSession.id == payload.session_id)
    count = session.execute(query.values(revoked_at=now)).rowcount
    if not count and payload.session_id is not None:
        raise HTTPException(404, '该账号没有此活动设备会话。')
    record_audit(session, actor_user_id=admin.id,
                 action='account.session.revoke' if payload.session_id else 'account.session.revoke_all',
                 reason=payload.reason,
                 after_value={'user_id': user_id, 'session_id': payload.session_id, 'revoked_count': count})
    session.commit()
    return {'revoked_count': count}
