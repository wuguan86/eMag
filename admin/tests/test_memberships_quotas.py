from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker
from sqlalchemy import create_engine

from app.auth.security import issue_session
from app.database import Base
from app.main import create_app
from app.memberships import routes as membership_routes
from app.models import (AuthSession, Membership, MembershipPlanVersion, QuotaAccount,
                        QuotaLedger, RedemptionCampaign, RedemptionCode, User)
from app.settings import Settings
from app.timestamps import as_utc


def make_membership_client(tmp_path):
    database_path = tmp_path / 'membership-test.sqlite3'
    engine = create_engine(f'sqlite:///{database_path}')
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    user_id = str(uuid4())
    token, token_hash, expires_at = issue_session(user_id)
    now = datetime.now(timezone.utc)
    plan = MembershipPlanVersion(id=str(uuid4()), plan_code='pro', version=1, name='专业版',
        entitlements={'gpsr_translate': {'monthly_limit': 3}}, is_published=True,
        published_at=now, created_by=user_id)
    code = 'campaign-code-12345'
    campaign = RedemptionCampaign(id=str(uuid4()), name='体验活动', plan_version_id=plan.id,
        duration_days=30, total_limit=1, used_count=0, starts_at=now - timedelta(minutes=1),
        ends_at=now + timedelta(days=1), is_active=True, created_by=user_id)
    with factory() as session:
        session.add_all([User(id=user_id, role='member', phone='+40123456789', is_active=True),
                         AuthSession(id=str(uuid4()), user_id=user_id, token_hash=token_hash,
                                     expires_at=expires_at), plan, campaign,
                         RedemptionCode(id=str(uuid4()), campaign_id=campaign.id,
                             code_hash=sha256(code.encode()).hexdigest(), is_active=True)])
        session.commit()
    settings = Settings('https://model.example/v1', 'test-model', 'model-test-key',
                        database_url=f'sqlite:///{database_path}',
                        allowed_origins=('chrome-extension://fmmgoccclamilkekkclfbfkladoejdgm',))
    client = TestClient(create_app(settings))
    client.__enter__()
    return client, factory, engine, token, code, plan.id


def test_extension_translation_headers_are_allowed_by_cors(tmp_path):
    client, _factory, engine, _token, _code, _plan_id = make_membership_client(tmp_path)
    try:
        response = client.options('/api/v1/gpsr/names/translate', headers={
            'Origin': 'chrome-extension://fmmgoccclamilkekkclfbfkladoejdgm',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key,x-client-version',
        })
        assert response.status_code == 200
        assert 'idempotency-key' in response.headers['access-control-allow-headers'].lower()
        assert 'x-client-version' in response.headers['access-control-allow-headers'].lower()
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_admin_plan_creation_with_bearer_ignores_seller_cookie_and_swagger_origin(tmp_path):
    client, factory, engine, seller_token, _code, _plan_id = make_membership_client(tmp_path)
    admin_id = str(uuid4())
    admin_token, admin_token_hash, expires_at = issue_session(admin_id)
    with factory() as session:
        session.add_all([
            User(id=admin_id, role='admin', username='operator', is_active=True),
            AuthSession(id=str(uuid4()), user_id=admin_id, token_hash=admin_token_hash,
                        expires_at=expires_at),
        ])
        session.commit()
    client.cookies.set('emag_session', seller_token)
    try:
        response = client.post('/api/v1/admin/membership/plans',
            headers={'Authorization': f'Bearer {admin_token}', 'Origin': 'http://testserver'},
            json={'plan_code': 'admin_test', 'name': '管理端测试套餐',
                  'reason': '测试管理端权限',
                  'entitlements': {'gpsr_translate': {'monthly_limit': 10}}})

        assert response.status_code == 201
        assert response.json()['plan_code'] == 'admin_test'
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_redeem_is_idempotent_and_entitlement_snapshot_survives_plan_update(tmp_path):
    client, factory, engine, token, code, plan_id = make_membership_client(tmp_path)
    headers = {'Authorization': f'Bearer {token}'}
    try:
        body = {'code': code, 'request_id': 'redemption-request-1'}
        first = client.post('/api/v1/membership/redeem', json=body, headers=headers)
        second = client.post('/api/v1/membership/redeem', json=body, headers=headers)
        assert first.status_code == 200
        assert second.json()['replayed'] is True
        assert first.json()['membership_id'] == second.json()['membership_id']
        with factory() as session:
            plan = session.get(MembershipPlanVersion, plan_id)
            plan.entitlements = {'gpsr_translate': {'monthly_limit': 99}}
            membership = session.scalar(select(Membership))
            assert membership.plan_snapshot['entitlements']['gpsr_translate']['monthly_limit'] == 3
            campaign = session.scalar(select(RedemptionCampaign))
            assert campaign.used_count == 1
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_higher_plan_redeems_immediately_and_raises_existing_monthly_quota(tmp_path):
    client, factory, engine, token, c3_code, c3_plan_id = make_membership_client(tmp_path)
    headers = {'Authorization': f'Bearer {token}'}
    c4_code = 'upgrade-c4-code-12345'
    try:
        with factory() as session:
            c3_plan = session.get(MembershipPlanVersion, c3_plan_id)
            c3_plan.entitlements = {'gpsr_translate': {'monthly_limit': 1}}
            user_id = session.scalar(select(User.id))
            c4_plan = MembershipPlanVersion(
                id=str(uuid4()), plan_code='c4-test', version=1, name='C4 测试套餐',
                entitlements={'gpsr_translate': {'monthly_limit': 500}}, is_published=True,
                published_at=datetime.now(timezone.utc), created_by=user_id)
            c4_campaign = RedemptionCampaign(
                id=str(uuid4()), name='C4 兑换测试', plan_version_id=c4_plan.id, duration_days=30,
                total_limit=2, used_count=0, starts_at=datetime.now(timezone.utc) - timedelta(minutes=1),
                ends_at=datetime.now(timezone.utc) + timedelta(days=1), is_active=True, created_by=user_id)
            session.add_all([c4_plan, c4_campaign, RedemptionCode(
                id=str(uuid4()), campaign_id=c4_campaign.id,
                code_hash=sha256(c4_code.encode()).hexdigest(), is_active=True)])
            session.commit()

        c3_redemption = client.post('/api/v1/membership/redeem', headers=headers, json={
            'code': c3_code, 'request_id': 'upgrade-scenario-c3-0001',
        })
        assert c3_redemption.status_code == 200
        reserved = client.post('/api/v1/quotas/reservations', headers=headers, json={
            'entitlement_key': 'gpsr_translate', 'request_id': 'upgrade-scenario-use-0001', 'units': 1,
        })
        assert reserved.status_code == 200
        settled = client.post('/api/v1/quotas/reservations/upgrade-scenario-use-0001/settle',
                              headers=headers, json={'status': 'success'})
        assert settled.status_code == 200
        with factory() as session:
            c3_membership = session.get(Membership, c3_redemption.json()['membership_id'])
            c3_plan = session.get(MembershipPlanVersion, c3_plan_id)
            renewal = membership_routes.grant_membership(
                session, c3_membership.user_id, c3_plan, 'gift', None, 30)
            session.commit()
            assert as_utc(renewal.starts_at) == as_utc(c3_membership.expires_at)

        c4_redemption = client.post('/api/v1/membership/redeem', headers=headers, json={
            'code': c4_code, 'request_id': 'upgrade-scenario-c4-0001',
        })
        assert c4_redemption.status_code == 200
        account = client.get('/api/v1/membership/me', headers=headers).json()
        assert any(item['plan']['name'] == 'C4 测试套餐' for item in account['memberships'])
        quota = next(item for item in account['quotas'] if item['entitlement_key'] == 'gpsr_translate')
        assert quota['monthly_limit'] == 500
        assert quota['consumed'] == 1
        assert quota['available'] == 499

        with factory() as session:
            c3_membership = session.get(Membership, c3_redemption.json()['membership_id'])
            c4_membership = session.get(Membership, c4_redemption.json()['membership_id'])
            assert as_utc(c4_membership.starts_at) <= datetime.now(timezone.utc)
            ledger = session.scalar(select(QuotaLedger).where(
                QuotaLedger.request_id == 'upgrade-scenario-use-0001'))
            quota_account = session.get(QuotaAccount, ledger.account_id)
            assert ledger.status == 'success' and quota_account.allowance == 1
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_quota_retry_settlement_and_unknown_result_reconciliation(tmp_path):
    client, factory, engine, token, _code, _plan_id = make_membership_client(tmp_path)
    headers = {'Authorization': f'Bearer {token}'}
    try:
        now = datetime.now(timezone.utc)
        with factory() as session:
            plan = session.get(MembershipPlanVersion, _plan_id)
            member_id = session.scalar(select(User.id))
            session.add(Membership(id=str(uuid4()), user_id=member_id, plan_version_id=plan.id,
                plan_snapshot={'plan_code': 'pro', 'version': 1, 'name': '专业版',
                               'entitlements': {'gpsr_translate': {'monthly_limit': 3}}},
                source='gift', starts_at=now - timedelta(minutes=1),
                expires_at=now + timedelta(days=30), status='active'))
            session.commit()
        first = client.post('/api/v1/quotas/reservations', headers=headers, json={
            'entitlement_key': 'gpsr_translate', 'request_id': 'translation-task-0001', 'units': 1,
        })
        replay = client.post('/api/v1/quotas/reservations', headers=headers, json={
            'entitlement_key': 'gpsr_translate', 'request_id': 'translation-task-0001', 'units': 1,
        })
        assert first.status_code == 200
        assert replay.json()['replayed'] is True
        assert client.post('/api/v1/quotas/reservations/translation-task-0001/settle', headers=headers,
                           json={'status': 'unknown'}).json()['status'] == 'pending_review'
        with factory() as session:
            account = session.scalar(select(QuotaAccount))
            assert account.reserved == 1
            assert account.consumed == 0
        assert client.post('/api/v1/quotas/reservations/translation-task-0001/settle', headers=headers,
                           json={'status': 'success', 'actual_units': 1}).json()['status'] == 'success'
        with factory() as session:
            account = session.scalar(select(QuotaAccount))
            assert account.reserved == 0
            assert account.consumed == 1
            assert session.scalar(select(QuotaLedger)).status == 'success'
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def test_utc_month_reset_and_membership_expiration(tmp_path, monkeypatch):
    client, factory, engine, token, _code, plan_id = make_membership_client(tmp_path)
    headers = {'Authorization': f'Bearer {token}'}
    utc_month_start = datetime(2027, 1, 1, tzinfo=timezone.utc)
    expires_at = utc_month_start + timedelta(seconds=1)
    try:
        with factory() as session:
            plan = session.get(MembershipPlanVersion, plan_id)
            member_id = session.scalar(select(User.id))
            session.add(Membership(id=str(uuid4()), user_id=member_id, plan_version_id=plan.id,
                plan_snapshot=membership_routes.snapshot(plan), source='gift',
                starts_at=utc_month_start - timedelta(days=5), expires_at=expires_at, status='active'))
            session.add(QuotaAccount(id=str(uuid4()), user_id=member_id, entitlement_key='gpsr_translate',
                period_start=utc_month_start.replace(year=2026, month=12),
                period_end=utc_month_start, allowance=3, consumed=3))
            session.commit()

        for now in (utc_month_start - timedelta(hours=8), utc_month_start - timedelta(seconds=1)):
            monkeypatch.setattr(membership_routes, 'utc_now', lambda: now)
            result = client.get('/api/v1/membership/me', headers=headers).json()
            assert result['quotas'][0]['available'] == 0
            assert datetime.fromisoformat(result['quotas'][0]['reset_at']) == utc_month_start
            assert datetime.fromisoformat(result['memberships'][0]['expires_at']) == expires_at

        monkeypatch.setattr(membership_routes, 'utc_now', lambda: utc_month_start)
        result = client.get('/api/v1/membership/me', headers=headers).json()
        assert result['quotas'][0]['available'] == 3
        assert datetime.fromisoformat(result['quotas'][0]['reset_at']) == utc_month_start.replace(month=2)

        monkeypatch.setattr(membership_routes, 'utc_now', lambda: expires_at)
        result = client.get('/api/v1/membership/me', headers=headers).json()
        assert result['memberships'] == []
        assert result['quotas'] == []
    finally:
        client.__exit__(None, None, None)
        engine.dispose()
