from datetime import datetime, timedelta
import re
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from .admin_users import member_by_id
from .audit import sanitize_audit_reason
from .auth.routes import get_database_session, require_admin
from .memberships.routes import utc_now
from .models import AuditLog, Membership, MembershipPlanVersion, QuotaAccount, QuotaLedger, RedemptionCampaign, User
from .timestamps import as_utc


router = APIRouter(prefix='/api/v1/admin', tags=['运营工作台'], dependencies=[Depends(require_admin)])
PageNumber = Annotated[int, Query(ge=1, le=1000)]
PAGE_SIZE = 20
AUDIT_ACTIONS = (
    'session.logout', 'session.revoke', 'session.revoke_all', 'account.deleted',
    'account.disable', 'account.restore', 'account.session.revoke', 'account.session.revoke_all',
    'membership.plan.create', 'membership.plan.publish', 'membership.campaign.create',
    'membership.campaign.disable', 'membership.redeem', 'membership.gift',
    'membership.compensation', 'membership.extend', 'membership.revoke', 'quota.reconcile',
)
AUDIT_IDS = {'user_id', 'session_id', 'plan_version_id', 'campaign_id', 'membership_id', 'ledger_id'}
AUDIT_TIMES = {'starts_at', 'expires_at', 'published_at'}
AUDIT_NUMBERS = {'version', 'used_count', 'code_count', 'revoked_count', 'units', 'reserved', 'consumed'}
AUDIT_FLAGS = {'session_revoked', 'session_active', 'all_sessions_active', 'account_active', 'is_active'}
AUDIT_STATUSES = {'active', 'disabled', 'deleted', 'revoked', 'pending_review', 'success', 'failed'}


def page_rows(session: Session, query, page: int) -> tuple[list, bool]:
    rows = session.scalars(query.offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1)).all()
    return rows[:PAGE_SIZE], page < 1000 and len(rows) > PAGE_SIZE


def utc_or_none(value: datetime | None) -> datetime | None:
    return as_utc(value) if value is not None else None


@router.get('/overview')
def overview(session: Session = Depends(get_database_session)) -> dict:
    now = utc_now()
    active = select(func.count(distinct(Membership.user_id))).join(User, User.id == Membership.user_id).where(
        User.is_active.is_(True), User.role == 'member', Membership.status == 'active',
        Membership.starts_at <= now, Membership.expires_at > now).scalar_subquery()
    pending = select(func.count(QuotaLedger.id)).where(QuotaLedger.status == 'pending_review').scalar_subquery()
    active_members, pending_quota = session.execute(select(active, pending)).one()
    return {'active_members': active_members, 'pending_quota': pending_quota, 'updated_at': now}


@router.get('/membership/plans')
def list_plans(page: PageNumber = 1, session: Session = Depends(get_database_session)) -> dict:
    items, more = page_rows(session, select(MembershipPlanVersion).order_by(
        MembershipPlanVersion.created_at.desc(), MembershipPlanVersion.version.desc(),
        MembershipPlanVersion.id.desc()), page)
    return {'items': [{'id': item.id, 'plan_code': item.plan_code, 'version': item.version, 'name': item.name,
                       'entitlements': {key: {'monthly_limit': value['monthly_limit']}
                                        for key, value in item.entitlements.items()},
                       'published_at': utc_or_none(item.published_at)} for item in items], 'has_more': more}


@router.get('/membership/campaigns')
def list_campaigns(page: PageNumber = 1, session: Session = Depends(get_database_session)) -> dict:
    items, more = page_rows(session, select(RedemptionCampaign).order_by(
        RedemptionCampaign.starts_at.desc(), RedemptionCampaign.id.desc()), page)
    return {'items': [{'id': item.id, 'name': item.name, 'plan_version_id': item.plan_version_id,
                       'starts_at': as_utc(item.starts_at), 'ends_at': as_utc(item.ends_at),
                       'total_limit': item.total_limit, 'used_count': item.used_count,
                       'is_active': item.is_active} for item in items], 'has_more': more}


@router.get('/membership/users/{user_id}')
def memberships_for_user(user_id: str, page: PageNumber = 1, session: Session = Depends(get_database_session)) -> dict:
    member_by_id(session, user_id)
    items, more = page_rows(session, select(Membership).where(Membership.user_id == user_id)
                            .order_by(Membership.starts_at.desc(), Membership.id.desc()), page)
    return {'items': [{'id': item.id, 'plan_version_id': item.plan_version_id, 'source': item.source,
                       'status': item.status, 'starts_at': as_utc(item.starts_at),
                       'expires_at': as_utc(item.expires_at)} for item in items], 'has_more': more}


@router.get('/quotas/pending')
def pending_quotas(page: PageNumber = 1, session: Session = Depends(get_database_session)) -> dict:
    query = select(QuotaLedger.id, QuotaLedger.user_id, QuotaLedger.entitlement_key, QuotaLedger.units,
                   QuotaLedger.updated_at, QuotaAccount.period_end).join(
        QuotaAccount, QuotaAccount.id == QuotaLedger.account_id
    ).where(QuotaLedger.status == 'pending_review').order_by(QuotaLedger.updated_at.desc(), QuotaLedger.id.desc())
    items = session.execute(query.offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1)).all()
    return {'items': [{'id': item.id, 'user_id': item.user_id, 'entitlement_key': item.entitlement_key,
                       'units': item.units, 'updated_at': as_utc(item.updated_at),
                       'reset_at': as_utc(item.period_end)} for item in items[:PAGE_SIZE]],
            'has_more': page < 1000 and len(items) > PAGE_SIZE}


def audit_summary(value: dict | None) -> dict:
    # 历史审计字段也按允许列表输出，避免旧记录中的正文或凭据扩散到管理端。
    output = {}
    for key, item in (value or {}).items():
        if key in AUDIT_IDS and isinstance(item, str) and re.fullmatch(r'[a-f0-9-]{36}', item):
            output[key] = item
        elif key in AUDIT_TIMES and isinstance(item, str) and re.fullmatch(r'[0-9T:+.Z-]{19,40}', item):
            output[key] = item
        elif key in AUDIT_NUMBERS and type(item) is int:
            output[key] = item
        elif key in AUDIT_FLAGS and type(item) is bool:
            output[key] = item
        elif key == 'status' and isinstance(item, str) and item in AUDIT_STATUSES:
            output[key] = item
    return output


@router.get('/audit')
def audit_log(start: datetime | None = None, end: datetime | None = None,
              actor_id: UUID | None = None, action: str | None = None, page: PageNumber = 1,
              session: Session = Depends(get_database_session)) -> dict:
    if any(value is not None and value.utcoffset() is None for value in (start, end)):
        raise HTTPException(422, '审计时间必须带时区。')
    until = as_utc(end) if end else utc_now()
    since = as_utc(start) if start else until - timedelta(days=7)
    if not timedelta(0) < until - since <= timedelta(days=90):
        raise HTTPException(422, '审计时间范围须大于零且最多为 90 天。')
    if action is not None and action not in AUDIT_ACTIONS:
        raise HTTPException(422, '审计操作类型无效。')
    query = select(AuditLog).where(AuditLog.created_at >= since, AuditLog.created_at < until,
                                   AuditLog.action.in_(AUDIT_ACTIONS))
    if actor_id is not None:
        query = query.where(AuditLog.actor_user_id == str(actor_id))
    if action is not None:
        query = query.where(AuditLog.action == action)
    items, more = page_rows(session, query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()), page)
    return {'items': [{'id': item.id, 'actor_id': item.actor_user_id, 'action': item.action,
                       'reason': sanitize_audit_reason(item.reason), 'created_at': as_utc(item.created_at),
                       'before': audit_summary(item.before_value), 'after': audit_summary(item.after_value)}
                      for item in items], 'has_more': more}
