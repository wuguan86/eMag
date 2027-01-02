from datetime import timedelta
from hashlib import sha256
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..admin_inputs import AuditedRequest
from ..audit import record_audit
from ..auth.routes import get_current_user, get_database_session, require_admin
from ..memberships.routes import current_entitlements, period_bounds, utc_now
from ..models import Membership, MembershipPlanVersion, QuotaAccount, QuotaLedger, User
from ..timestamps import as_utc

router = APIRouter(prefix='/api/v1', tags=['额度'])


class ReserveRequest(BaseModel):
    entitlement_key: str = Field(min_length=1, max_length=64)
    request_id: str = Field(min_length=8, max_length=100)
    units: int = Field(default=1, ge=1, le=100000)


class SettleRequest(BaseModel):
    status: str = Field(pattern=r'^(success|failed|unknown)$')
    actual_units: int | None = Field(default=None, ge=0, le=100000)


class ReconcileRequest(SettleRequest, AuditedRequest):
    pass


class GrantRequest(AuditedRequest):
    user_id: str = Field(min_length=1, max_length=36)
    plan_version_id: str = Field(min_length=1, max_length=36)
    duration_days: int = Field(ge=1, le=3650)
    source: str = Field(default='gift', pattern=r'^(gift|compensation)$')


class MembershipChangeRequest(AuditedRequest):
    action: str = Field(pattern=r'^(extend|revoke)$')
    days: int | None = Field(default=None, ge=1, le=3650)


@router.post('/quotas/reservations')
def reserve(payload: ReserveRequest, user: User = Depends(get_current_user),
            session: Session = Depends(get_database_session)) -> dict:
    payload_hash = sha256(f'{payload.entitlement_key}:{payload.units}'.encode()).hexdigest()
    # 先锁用户，再查询请求标识，确保等待最后一份额度的重试可以读到已提交的流水。
    session.scalar(select(User.id).where(User.id == user.id).with_for_update())
    existing = session.scalar(select(QuotaLedger).where(QuotaLedger.request_id == payload.request_id))
    if existing:
        if (existing.user_id != user.id or existing.entitlement_key != payload.entitlement_key
                or existing.payload_hash != payload_hash):
            raise HTTPException(409, '请求标识已用于其他额度请求。')
        return ledger_result(existing, replayed=True)
    now = utc_now()
    _, entitlements = current_entitlements(session, user.id, now)
    definition = entitlements.get(payload.entitlement_key)
    if definition is None:
        raise HTTPException(403, '当前会员不包含此项权益。')
    allowance = int(definition.get('monthly_limit', 0))
    start, end = period_bounds(now)
    account = session.scalar(select(QuotaAccount).where(
        QuotaAccount.user_id == user.id, QuotaAccount.entitlement_key == payload.entitlement_key,
        QuotaAccount.period_start == start).with_for_update())
    if account is None:
        account = QuotaAccount(id=str(uuid4()), user_id=user.id,
            entitlement_key=payload.entitlement_key, period_start=start, period_end=end,
            allowance=allowance)
        session.add(account)
        session.flush()
    else:
        account.allowance = max(account.allowance, allowance)
    if account.allowance - account.reserved - account.consumed < payload.units:
        raise HTTPException(429, '本周期可用额度不足。')
    account.reserved += payload.units
    ledger = QuotaLedger(id=str(uuid4()), user_id=user.id, account_id=account.id,
        request_id=payload.request_id, entitlement_key=payload.entitlement_key,
        payload_hash=payload_hash, units=payload.units, status='reserved')
    session.add(ledger)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        repeated = session.scalar(select(QuotaLedger).where(QuotaLedger.request_id == payload.request_id))
        if repeated and repeated.user_id == user.id and repeated.payload_hash == payload_hash:
            return ledger_result(repeated, replayed=True)
        raise HTTPException(409, '额度请求发生并发冲突，请使用原请求标识重试。') from None
    return ledger_result(ledger, replayed=False)


@router.post('/quotas/reservations/{request_id}/settle')
def settle(request_id: str, payload: SettleRequest, user: User = Depends(get_current_user),
           session: Session = Depends(get_database_session)) -> dict:
    ledger = session.scalar(select(QuotaLedger).where(
        QuotaLedger.request_id == request_id, QuotaLedger.user_id == user.id).with_for_update())
    if not ledger:
        raise HTTPException(404, '额度预占记录不存在。')
    if ledger.status in {'success', 'failed'}:
        return ledger_result(ledger, replayed=True)
    account = session.scalar(select(QuotaAccount).where(QuotaAccount.id == ledger.account_id).with_for_update())
    if not account:
        raise HTTPException(409, '额度账户不存在，需人工核对。')
    if payload.status == 'unknown':
        ledger.status = 'pending_review'
    elif payload.status == 'failed':
        account.reserved -= ledger.units
        ledger.status = 'failed'
    else:
        actual = payload.actual_units if payload.actual_units is not None else ledger.units
        if actual > ledger.units:
            raise HTTPException(422, '实际计量不能超过已预占额度。')
        account.reserved -= ledger.units
        account.consumed += actual
        ledger.units = actual
        ledger.status = 'success'
    session.commit()
    return ledger_result(ledger, replayed=False)


@router.post('/admin/quotas/reservations/{request_id}/reconcile')
def reconcile(request_id: str, payload: ReconcileRequest, admin: User = Depends(require_admin),
              session: Session = Depends(get_database_session)) -> dict:
    ledger = session.scalar(select(QuotaLedger).where(
        QuotaLedger.request_id == request_id).with_for_update())
    reconcile_ledger(session, ledger, admin, payload)
    return ledger_result(ledger, replayed=False)


@router.post('/admin/quotas/pending/{ledger_id}/reconcile')
def reconcile_by_id(ledger_id: str, payload: ReconcileRequest, admin: User = Depends(require_admin),
                    session: Session = Depends(get_database_session)) -> dict:
    ledger = session.scalar(select(QuotaLedger).where(QuotaLedger.id == ledger_id).with_for_update())
    reconcile_ledger(session, ledger, admin, payload)
    return {'id': ledger.id, 'status': ledger.status, 'units': ledger.units}


def reconcile_ledger(session: Session, ledger: QuotaLedger | None, admin: User, payload: ReconcileRequest) -> None:
    if payload.status == 'unknown':
        raise HTTPException(422, '对账结果必须为成功或明确失败。')
    if not ledger or ledger.status != 'pending_review':
        raise HTTPException(409, '仅待核实记录可人工对账。')
    account = session.scalar(select(QuotaAccount).where(QuotaAccount.id == ledger.account_id).with_for_update())
    if not account or account.reserved < ledger.units:
        raise HTTPException(409, '额度账户或预占数量异常，需核对原始流水。')
    previous = {'status': ledger.status, 'units': ledger.units, 'reserved': account.reserved,
                'consumed': account.consumed}
    if payload.status == 'failed':
        account.reserved -= ledger.units
        ledger.status = 'failed'
    else:
        actual = payload.actual_units if payload.actual_units is not None else ledger.units
        if actual > ledger.units:
            raise HTTPException(422, '实际计量不能超过已预占额度。')
        account.reserved -= ledger.units
        account.consumed += actual
        ledger.units = actual
        ledger.status = 'success'
    record_audit(session, actor_user_id=admin.id, action='quota.reconcile', reason=payload.reason, before_value=previous,
                 after_value={'ledger_id': ledger.id, 'user_id': ledger.user_id, 'status': ledger.status,
                              'units': ledger.units, 'reserved': account.reserved, 'consumed': account.consumed})
    session.commit()


def finish_model_quota(session: Session, ledger_id: str, status: str, result: dict | None = None) -> None:
    # 模型调用期间额度可能被其他任务或人工对账更新，结算时重新锁定并读取余额。
    ledger = session.get(QuotaLedger, ledger_id, with_for_update=True, populate_existing=True)
    if ledger is None or ledger.status != 'reserved':
        raise HTTPException(409, '翻译额度状态已变更，请查询原请求。')
    if status != 'pending_review':
        account = session.get(QuotaAccount, ledger.account_id, with_for_update=True, populate_existing=True)
        if account is None or account.reserved < ledger.units:
            raise HTTPException(409, '翻译预占额度异常，需核对原始流水。')
        account.reserved -= ledger.units
        if status == 'success':
            account.consumed += ledger.units
    ledger.status = status
    ledger.result = result
    session.commit()


@router.post('/admin/membership/grants', status_code=201)
def grant(payload: GrantRequest, admin: User = Depends(require_admin),
          session: Session = Depends(get_database_session)) -> dict:
    from ..memberships.routes import grant_membership
    target = session.get(User, payload.user_id)
    plan = session.get(MembershipPlanVersion, payload.plan_version_id)
    if not target or target.role != 'member' or not target.is_active or not plan or not plan.is_published:
        raise HTTPException(404, '账号或已发布套餐版本不存在。')
    item = grant_membership(session, target.id, plan, payload.source, None, payload.duration_days)
    record_audit(session, actor_user_id=admin.id, action=f'membership.{payload.source}', reason=payload.reason,
                 after_value={'user_id': target.id, 'membership_id': item.id, 'plan_version_id': plan.id,
                              'expires_at': item.expires_at})
    session.commit()
    return {'membership_id': item.id, 'starts_at': as_utc(item.starts_at), 'expires_at': as_utc(item.expires_at)}


@router.post('/admin/membership/{membership_id}/change')
def change_membership(membership_id: str, payload: MembershipChangeRequest,
                      admin: User = Depends(require_admin),
                      session: Session = Depends(get_database_session)) -> dict:
    owner = session.scalar(select(Membership.user_id).where(Membership.id == membership_id))
    if not owner:
        raise HTTPException(404, '会员权益记录不存在。')
    session.scalar(select(User.id).where(User.id == owner).with_for_update())
    item = session.scalar(select(Membership).where(Membership.id == membership_id).with_for_update())
    if not item:
        raise HTTPException(404, '会员权益记录不存在。')
    before = {'status': item.status, 'starts_at': item.starts_at, 'expires_at': item.expires_at}
    if payload.action == 'extend':
        if payload.days is None or item.status != 'active':
            raise HTTPException(422, '延期需要提供天数且权益必须有效。')
        item.expires_at = max(as_utc(item.expires_at), utc_now()) + timedelta(days=payload.days)
    elif item.status == 'active':
        item.status = 'revoked'
    else:
        return {'membership_id': item.id, 'status': item.status, 'expires_at': as_utc(item.expires_at)}
    record_audit(session, actor_user_id=admin.id, action=f'membership.{payload.action}', reason=payload.reason,
                 before_value=before,
                 after_value={'membership_id': item.id, 'user_id': item.user_id, 'status': item.status,
                              'starts_at': item.starts_at, 'expires_at': item.expires_at})
    session.commit()
    return {'membership_id': item.id, 'status': item.status, 'expires_at': as_utc(item.expires_at)}


def ledger_result(item: QuotaLedger, replayed: bool) -> dict:
    return {'request_id': item.request_id, 'entitlement_key': item.entitlement_key,
            'units': item.units, 'status': item.status, 'replayed': replayed}
