from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..admin_inputs import AuditedRequest
from ..audit import record_audit
from ..auth.routes import get_current_user, get_database_session, require_admin
from ..models import (Membership, MembershipPlanVersion, QuotaAccount, RedemptionCampaign,
                      RedemptionCode, RedemptionRecord, User)
from ..timestamps import as_utc

router = APIRouter(prefix='/api/v1', tags=['会员与权益'])
UTC = timezone.utc


def utc_now() -> datetime:
    return datetime.now(UTC)


def period_bounds(now: datetime) -> tuple[datetime, datetime]:
    start = as_utc(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start.month == 12:
        end = start.replace(year=start.year + 1, month=1)
    else:
        end = start.replace(month=start.month + 1)
    return start, end


def membership_payload(item: Membership) -> dict[str, object]:
    return {'id': item.id, 'source': item.source, 'starts_at': as_utc(item.starts_at),
            'expires_at': as_utc(item.expires_at), 'status': item.status, 'plan': item.plan_snapshot}


def current_entitlements(session: Session, user_id: str, now: datetime) -> tuple[list[Membership], dict[str, dict]]:
    memberships = session.scalars(select(Membership).where(
        Membership.user_id == user_id, Membership.status == 'active',
        Membership.starts_at <= now, Membership.expires_at > now).order_by(Membership.expires_at.desc())).all()
    effective: dict[str, dict] = {}
    for membership in memberships:
        for key, value in membership.plan_snapshot.get('entitlements', {}).items():
            previous = effective.get(key)
            if previous is None or int(value.get('monthly_limit', 0)) > int(previous.get('monthly_limit', 0)):
                effective[key] = value
    return memberships, effective


def snapshot(plan: MembershipPlanVersion) -> dict:
    return {'plan_code': plan.plan_code, 'version': plan.version, 'name': plan.name,
            'entitlements': plan.entitlements}


def grant_membership(session: Session, user_id: str, plan: MembershipPlanVersion,
                     source: str, credential_id: str | None, duration_days: int) -> Membership:
    # 同一卖家的兑换和赠送串行排期，首次发放时也有固定的锁定行。
    active = session.scalar(select(User.is_active).where(User.id == user_id).with_for_update())
    if not active:
        raise HTTPException(409, '卖家账号已停用或不存在。')
    now = utc_now()
    same_plan_expiries = session.scalars(select(Membership.expires_at).join(
        MembershipPlanVersion, Membership.plan_version_id == MembershipPlanVersion.id
    ).where(
        Membership.user_id == user_id, Membership.status == 'active',
        MembershipPlanVersion.plan_code == plan.plan_code, Membership.expires_at > now
    ).with_for_update()).all()
    expiry = max((as_utc(value) for value in same_plan_expiries), default=None)
    starts_at = max(as_utc(expiry), now) if expiry is not None else now
    membership = Membership(id=str(uuid4()), user_id=user_id, plan_version_id=plan.id,
                            plan_snapshot=snapshot(plan), source=source, credential_id=credential_id,
                            starts_at=starts_at, expires_at=starts_at + timedelta(days=duration_days),
                            status='active')
    session.add(membership)
    return membership


class PlanCreate(AuditedRequest):
    plan_code: str = Field(min_length=2, max_length=64, pattern=r'^[a-z0-9_-]+$')
    name: str = Field(min_length=1, max_length=120)
    entitlements: dict[str, dict]


class CampaignCreate(AuditedRequest):
    name: str = Field(min_length=1, max_length=120)
    plan_version_id: str = Field(min_length=1, max_length=36)
    duration_days: int = Field(ge=1, le=3650)
    total_limit: int = Field(ge=1, le=1_000_000)
    starts_at: datetime
    ends_at: datetime
    code_count: int = Field(default=1, ge=1, le=10000)


class RedeemRequest(BaseModel):
    code: str = Field(min_length=8, max_length=128)
    request_id: str = Field(min_length=8, max_length=100)


@router.get('/membership/plans')
def public_plans(session: Session = Depends(get_database_session)) -> list[dict]:
    plans = session.scalars(select(MembershipPlanVersion).where(
        MembershipPlanVersion.is_published.is_(True)).order_by(
            MembershipPlanVersion.plan_code, MembershipPlanVersion.version.desc())).all()
    latest: dict[str, MembershipPlanVersion] = {}
    for plan in plans:
        latest.setdefault(plan.plan_code, plan)
    return [{'plan_code': item.plan_code, 'version': item.version, 'name': item.name,
             'entitlements': item.entitlements} for item in latest.values()]


@router.get('/membership/me')
def my_membership(user: User = Depends(get_current_user),
                  session: Session = Depends(get_database_session)) -> dict:
    now = utc_now()
    memberships, entitlements = current_entitlements(session, user.id, now)
    start, end = period_bounds(now)
    balances = []
    for key, definition in entitlements.items():
        account = session.scalar(select(QuotaAccount).where(
            QuotaAccount.user_id == user.id, QuotaAccount.entitlement_key == key,
            QuotaAccount.period_start == start))
        limit = int(definition.get('monthly_limit', 0))
        effective_limit = max(account.allowance, limit) if account else limit
        reserved = account.reserved if account else 0
        consumed = account.consumed if account else 0
        balances.append({'entitlement_key': key, 'monthly_limit': effective_limit, 'reserved': reserved,
                         'consumed': consumed, 'available': max(0, effective_limit - reserved - consumed),
                         'period_start': start, 'reset_at': end})
    return {'memberships': [membership_payload(item) for item in memberships], 'quotas': balances,
            'timezone': 'UTC', 'updated_at': now}


@router.post('/membership/redeem')
def redeem(payload: RedeemRequest, user: User = Depends(get_current_user),
           session: Session = Depends(get_database_session)) -> dict:
    code_hash = hashlib.sha256(payload.code.strip().encode()).hexdigest()
    code = session.scalar(select(RedemptionCode).where(
        RedemptionCode.code_hash == code_hash).with_for_update())
    existing = session.scalar(select(RedemptionRecord).where(
        RedemptionRecord.user_id == user.id, RedemptionRecord.request_id == payload.request_id))
    if existing:
        if code is None or existing.code_id != code.id:
            raise HTTPException(409, '请求标识已用于其他兑换码。')
        return {'redemption_id': existing.id, 'membership_id': existing.membership_id, 'replayed': True}
    now = utc_now()
    campaign = session.scalar(select(RedemptionCampaign).where(
        RedemptionCampaign.id == code.campaign_id).with_for_update()) if code else None
    if not code or not code.is_active or not campaign or not campaign.is_active:
        raise HTTPException(400, '兑换码无效或已停用。')
    if not as_utc(campaign.starts_at) <= now < as_utc(campaign.ends_at) or campaign.used_count >= campaign.total_limit:
        raise HTTPException(400, '兑换活动未开始、已结束或名额已用完。')
    duplicate = session.scalar(select(RedemptionRecord.id).where(RedemptionRecord.code_id == code.id))
    if duplicate:
        raise HTTPException(409, '该兑换码已使用。')
    plan = session.get(MembershipPlanVersion, campaign.plan_version_id)
    if not plan:
        raise HTTPException(409, '兑换权益配置不可用。')
    campaign.used_count += 1
    membership = grant_membership(session, user.id, plan, 'redeem', code.id, campaign.duration_days)
    record = RedemptionRecord(id=str(uuid4()), user_id=user.id, campaign_id=campaign.id,
                              code_id=code.id, request_id=payload.request_id, membership_id=membership.id)
    session.add(record)
    try:
        session.flush()
        record_audit(session, actor_user_id=user.id, action='membership.redeem', reason='用户兑换会员权益',
                     before_value={'used_count': campaign.used_count - 1},
                     after_value={'used_count': campaign.used_count, 'membership_id': membership.id})
        session.commit()
    except IntegrityError:
        session.rollback()
        repeated = session.scalar(select(RedemptionRecord).where(
            RedemptionRecord.user_id == user.id, RedemptionRecord.request_id == payload.request_id))
        if repeated:
            return {'redemption_id': repeated.id, 'membership_id': repeated.membership_id, 'replayed': True}
        raise HTTPException(409, '兑换名额或兑换码已被其他请求使用。') from None
    return {'redemption_id': record.id, 'membership_id': membership.id, 'replayed': False}


@router.post('/admin/membership/plans', status_code=201)
def create_plan(payload: PlanCreate, admin: User = Depends(require_admin),
                session: Session = Depends(get_database_session)) -> dict:
    valid_entitlements = all(
        1 <= len(key) <= 64 and isinstance(value.get('monthly_limit'), int)
        and not isinstance(value.get('monthly_limit'), bool) and value['monthly_limit'] >= 0
        for key, value in payload.entitlements.items())
    if not payload.name.strip():
        raise HTTPException(422, '请填写套餐名称。')
    if not payload.entitlements or not valid_entitlements:
        raise HTTPException(422, '权益配置必须包含非负月额度。')
    version = (session.scalar(select(MembershipPlanVersion.version).where(
        MembershipPlanVersion.plan_code == payload.plan_code).order_by(
            MembershipPlanVersion.version.desc()).limit(1)) or 0) + 1
    item = MembershipPlanVersion(id=str(uuid4()), plan_code=payload.plan_code, version=version,
                                 name=payload.name, entitlements=payload.entitlements,
                                 is_published=False, created_by=admin.id)
    session.add(item)
    record_audit(session, actor_user_id=admin.id, action='membership.plan.create', reason=payload.reason,
                 after_value={'plan_version_id': item.id, 'plan_code': item.plan_code, 'version': version})
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, '该套餐已有新版本，请刷新列表后重试。') from None
    return {'id': item.id, 'plan_code': item.plan_code, 'version': version}


@router.post('/admin/membership/plans/{plan_id}/publish')
def publish_plan(plan_id: str, payload: AuditedRequest, admin: User = Depends(require_admin),
                 session: Session = Depends(get_database_session)) -> dict:
    item = session.scalar(select(MembershipPlanVersion).where(
        MembershipPlanVersion.id == plan_id).with_for_update())
    if not item:
        raise HTTPException(404, '套餐版本不存在。')
    if not item.is_published:
        item.is_published = True
        item.published_at = utc_now()
        record_audit(session, actor_user_id=admin.id, action='membership.plan.publish', reason=payload.reason,
                     after_value={'plan_version_id': item.id, 'plan_code': item.plan_code, 'version': item.version,
                                  'published_at': item.published_at})
        session.commit()
    return {'id': item.id, 'published_at': as_utc(item.published_at) if item.published_at else None}


@router.post('/admin/membership/campaigns', status_code=201)
def create_campaign(payload: CampaignCreate, admin: User = Depends(require_admin),
                    session: Session = Depends(get_database_session)) -> dict:
    plan = session.get(MembershipPlanVersion, payload.plan_version_id)
    starts_at, ends_at = as_utc(payload.starts_at), as_utc(payload.ends_at)
    if not payload.name.strip():
        raise HTTPException(422, '请填写活动名称。')
    if not plan or not plan.is_published or ends_at <= starts_at:
        raise HTTPException(422, '活动必须关联已发布套餐且有效期正确。')
    campaign = RedemptionCampaign(id=str(uuid4()), name=payload.name, plan_version_id=plan.id,
        duration_days=payload.duration_days, total_limit=payload.total_limit,
        starts_at=starts_at, ends_at=ends_at, created_by=admin.id)
    codes = []
    session.add(campaign)
    for _ in range(payload.code_count):
        raw = secrets.token_urlsafe(18)
        session.add(RedemptionCode(id=str(uuid4()), campaign_id=campaign.id,
                                   code_hash=hashlib.sha256(raw.encode()).hexdigest()))
        codes.append(raw)
    record_audit(session, actor_user_id=admin.id, action='membership.campaign.create', reason=payload.reason,
                 after_value={'campaign_id': campaign.id, 'plan_version_id': plan.id, 'code_count': len(codes),
                              'is_active': True})
    session.commit()
    return {'campaign_id': campaign.id, 'codes': codes}


@router.post('/admin/membership/campaigns/{campaign_id}/disable')
def disable_campaign(campaign_id: str, payload: AuditedRequest, admin: User = Depends(require_admin),
                     session: Session = Depends(get_database_session)) -> dict:
    campaign = session.scalar(select(RedemptionCampaign).where(RedemptionCampaign.id == campaign_id).with_for_update())
    if not campaign:
        raise HTTPException(404, '兑换活动不存在。')
    if campaign.is_active:
        # 兑换时同样锁定活动并检查状态，停用活动即停用其所有未使用的代码。
        campaign.is_active = False
        record_audit(session, actor_user_id=admin.id, action='membership.campaign.disable', reason=payload.reason,
                     before_value={'is_active': True}, after_value={'campaign_id': campaign_id, 'is_active': False})
        session.commit()
    return {'campaign_id': campaign_id, 'is_active': False}
