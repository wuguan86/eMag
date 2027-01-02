from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pyotp
import pytest
from sqlalchemy import select

from app.auth.security import hash_password, issue_session
from app.models import AuthSession, AuditLog, QuotaAccount, QuotaLedger, User
from test_admin_auth import make_client


ADMIN = '/api/v1/admin'


@pytest.fixture
def dashboard(tmp_path):
    client, factory, secret, admin_id, member_id, engine = make_client(tmp_path)
    try:
        login = client.post(f'{ADMIN}/auth/login', json={
            'username': 'operator', 'password': 'correct horse battery staple', 'totp_code': pyotp.TOTP(secret).now(),
        })
        assert login.status_code == 200
        assert login.headers['cache-control'] == 'no-store'
        yield client, factory, {
            'Origin': 'https://testserver',
            'X-CSRF-Token': client.cookies.get('emag_admin_csrf'),
        }, admin_id, member_id
    finally:
        client.__exit__(None, None, None)
        engine.dispose()


def issue_device(factory, member_id):
    token, token_hash, expires_at = issue_session(member_id)
    device_id = str(uuid4())
    with factory() as session:
        session.add(AuthSession(id=device_id, user_id=member_id, token_hash=token_hash, expires_at=expires_at,
                                client_type='extension', device_name='卖家填写的内部资料'))
        session.commit()
    return device_id, {'Authorization': f'Bearer {token}'}


def test_user_lookup_and_session_revocation(dashboard):
    client, factory, admin, admin_id, member_id = dashboard
    first_device, first_session = issue_device(factory, member_id)
    second_device, second_session = issue_device(factory, member_id)
    lookup = f'{ADMIN}/users/lookup'
    seller = f'{ADMIN}/users/{member_id}'
    assert client.post(lookup, json={'by': 'id', 'value': member_id}).status_code == 403
    assert client.post(lookup, headers=first_session, json={'by': 'id', 'value': member_id}).status_code == 403
    assert client.get(f'{ADMIN}/audit', headers=first_session).status_code == 403
    by_phone = client.post(lookup, headers=admin, json={'by': 'phone', 'value': '+40 (123) 456-789'})
    by_id = client.post(lookup, headers=admin, json={'by': 'id', 'value': member_id})
    assert by_phone.json() == by_id.json() == {
        'id': member_id, 'masked_phone': '***6789', 'status': 'active',
        'membership_status': 'inactive', 'membership_expires_at': None,
    }
    assert client.post(lookup, headers=admin, json={'by': 'id', 'value': admin_id}).status_code == 404
    assert client.post(lookup, headers=admin, json={'by': 'phone', 'value': '+40456789'}).status_code == 422
    devices = client.get(f'{seller}/sessions', headers=admin).json()['items']
    assert {device['id'] for device in devices} == {first_device, second_device}
    assert set(devices[0]) == {'id', 'client_type', 'created_at', 'last_used_at', 'expires_at'}
    assert client.post(f'{seller}/sessions/revoke', headers=admin,
                       json={'session_id': first_device, 'reason': '  '}).status_code == 422
    assert client.post(f'{seller}/sessions/revoke', headers=admin,
                       json={'session_id': first_device, 'reason': '卖家请求移除旧设备'}).json() == {'revoked_count': 1}
    assert client.get('/api/v1/auth/me', headers=first_session).status_code == 401
    assert client.get('/api/v1/auth/me', headers=second_session).status_code == 200
    assert client.post(f'{seller}/sessions/revoke', headers=admin,
                       json={'reason': '卖家请求撤销全部设备'}).json() == {'revoked_count': 1}
    assert client.get('/api/v1/auth/me', headers=second_session).status_code == 401
    log = client.get(f'{ADMIN}/audit', headers=admin, params={
        'action': 'account.session.revoke', 'actor_id': admin_id,
    }).json()['items'][0]
    assert log['actor_id'] == admin_id
    assert log['reason'] == '卖家请求移除旧设备'
    assert log['after'] == {'user_id': member_id, 'session_id': first_device, 'revoked_count': 1}


def test_status_change_revokes_sessions_and_preserves_account_deletion(dashboard):
    client, factory, admin, admin_id, member_id = dashboard
    _, first_session = issue_device(factory, member_id)
    _, second_session = issue_device(factory, member_id)
    status_path = f'{ADMIN}/users/{member_id}/status'
    credentials = {'phone': '+40123456789', 'password': 'seller-test-password', 'client_type': 'extension'}
    with factory() as session:
        session.get(User, member_id).password_hash = hash_password(credentials['password'])
        session.commit()

    result = client.post(status_path, headers=admin,
                         json={'active': False, 'reason': '账号复核 +40 (123) 456-789 password:private-value'})
    assert result.json() == {'status': 'disabled', 'revoked_count': 2}
    for headers in (first_session, second_session):
        assert client.get('/api/v1/auth/me', headers=headers).status_code == 401
    assert client.post('/api/v1/auth/login/password', json=credentials).status_code == 401
    result = client.post(status_path, headers=admin, json={'active': True, 'reason': '已完成复核'})
    assert result.json() == {'status': 'active', 'revoked_count': 0}
    for headers in (first_session, second_session):
        assert client.get('/api/v1/auth/me', headers=headers).status_code == 401
    login = client.post('/api/v1/auth/login/password', json=credentials)
    assert login.status_code == 200
    new_session = {'Authorization': 'Bearer ' + login.json()['access_token']}
    assert client.delete('/api/v1/auth/account', headers=new_session).status_code == 204
    assert client.post(status_path, headers=admin, json={'active': True, 'reason': '尝试恢复账号'}).status_code == 409
    log = client.get(f'{ADMIN}/audit', headers=admin, params={'action': 'account.disable'}).json()['items'][0]
    assert log['actor_id'] == admin_id and log['after']['user_id'] == member_id
    assert log['before'] == {'status': 'active'}
    assert log['after']['revoked_count'] == 2
    assert log['reason'] == '账号复核 [手机号已脱敏] [凭据已脱敏]'


def test_membership_operations_and_quota_reconciliation_are_auditable(dashboard):
    client, factory, admin, admin_id, member_id = dashboard
    _, member = issue_device(factory, member_id)
    membership = f'{ADMIN}/membership'
    reason = {'reason': '运营验收记录'}
    new_plan = {'name': '运营测试套餐', 'plan_code': 'ops-test',
                'entitlements': {'gpsr_translate': {'monthly_limit': 5}}}
    assert client.post(f'{membership}/plans', headers=admin, json=new_plan).status_code == 422
    response = client.post(f'{membership}/plans', headers=admin, json={**new_plan, **reason})
    assert response.status_code == 201
    plan_id = response.json()['id']
    assert client.post(f'{membership}/plans/{plan_id}/publish', headers=admin, json=reason).status_code == 200
    assert client.get(f'{membership}/plans', headers=admin).json()['items'][0]['published_at']
    now = datetime.now(timezone.utc)
    campaign = client.post(f'{membership}/campaigns', headers=admin, json={
        'name': '运营测试活动', 'plan_version_id': plan_id, 'duration_days': 5, 'total_limit': 1,
        'starts_at': (now - timedelta(minutes=1)).isoformat(), 'ends_at': (now + timedelta(days=1)).isoformat(), **reason,
    })
    assert campaign.status_code == 201
    code = campaign.json()['codes'][0]
    campaign_id = campaign.json()['campaign_id']
    assert code not in client.get(f'{membership}/campaigns', headers=admin).text
    assert client.post(f'{membership}/campaigns/{campaign_id}/disable', headers=admin, json=reason).status_code == 200
    assert client.post('/api/v1/membership/redeem', headers=member,
                       json={'request_id': 'disabled-campaign-test', 'code': code}).status_code == 400

    grant = client.post(f'{membership}/grants', headers=admin,
                        json={'user_id': member_id, 'duration_days': 5, 'plan_version_id': plan_id, **reason})
    assert grant.status_code == 201
    membership_id = grant.json()['membership_id']
    change = f'{membership}/{membership_id}/change'
    assert client.post(change, headers=admin, json={'action': 'extend', 'days': 3, **reason}).status_code == 200
    assert client.get(f'{membership}/users/{member_id}', headers=admin).json()['items'][0]['id'] == membership_id
    request_id = 'dashboard-settlement-test'
    reserve = client.post('/api/v1/quotas/reservations', headers=member,
                          json={'entitlement_key': 'gpsr_translate', 'request_id': request_id, 'units': 2})
    assert reserve.status_code == 200
    assert client.post(f'/api/v1/quotas/reservations/{request_id}/settle', headers=member,
                       json={'status': 'unknown'}).json()['status'] == 'pending_review'
    with factory() as session:
        session.scalar(select(QuotaLedger)).result = {'model_body': '不能进入运营响应的模型正文'}
        session.commit()
    assert client.get(f'{ADMIN}/overview', headers=admin).json()['active_members'] == 1
    pending = client.get(f'{ADMIN}/quotas/pending', headers=admin).json()['items'][0]
    assert set(pending) == {'id', 'user_id', 'entitlement_key', 'units', 'updated_at', 'reset_at'}
    reset_at = datetime.fromisoformat(pending['reset_at'])
    assert reset_at.utcoffset() == timedelta() and (reset_at.day, reset_at.hour) == (1, 0)
    reconcile = f'{ADMIN}/quotas/pending/{pending["id"]}/reconcile'
    assert client.post(reconcile, headers=admin, json={'status': 'success'}).status_code == 422
    assert client.post(reconcile, headers=admin,
                       json={'status': 'success', 'actual_units': 3, **reason}).status_code == 422
    assert client.post(reconcile, headers=admin, json={'status': 'success', 'actual_units': 1, **reason}).status_code == 200
    assert client.post(reconcile, headers=admin, json={'status': 'failed', **reason}).status_code == 409
    assert client.get(f'{ADMIN}/overview', headers=admin).json()['pending_quota'] == 0
    assert client.post(change, headers=admin, json={'action': 'revoke', **reason}).status_code == 200

    response = client.get(f'{ADMIN}/audit', headers=admin, params={'actor_id': admin_id})
    assert code not in response.text and '不能进入运营响应的模型正文' not in response.text
    entries = {item['action']: item for item in response.json()['items']}
    assert entries['membership.plan.create']['after']['plan_version_id'] == plan_id
    assert entries['membership.plan.publish']['after']['plan_version_id'] == plan_id
    assert entries['membership.extend']['after']['membership_id'] == membership_id
    assert entries['quota.reconcile']['after']['ledger_id'] == pending['id']
    assert entries['quota.reconcile']['reason'] == reason['reason']
    with factory() as session:
        account = session.scalar(select(QuotaAccount))
        assert account.reserved == 0 and account.consumed == 1


def test_audit_filters_are_bounded_and_drop_unapproved_history_fields(dashboard):
    client, factory, admin, admin_id, _member_id = dashboard
    now = datetime.now(timezone.utc)
    with factory() as session:
        session.add_all([AuditLog(id=str(uuid4()), actor_user_id=admin_id, action='session.logout',
                                  reason='历史退出', after_value={'password_hash': '不应返回', 'session_revoked': True},
                                  created_at=now - timedelta(minutes=1)) for _ in range(21)])
        session.commit()
    path = f'{ADMIN}/audit'
    first = client.get(path, headers=admin, params={'end': now.isoformat()}).json()
    second = client.get(path, headers=admin, params={'end': now.isoformat(), 'page': 2}).json()
    assert first['has_more'] and len(first['items']) == 20
    assert not second['has_more'] and len(second['items']) == 1
    assert second['items'][0]['id'] not in {item['id'] for item in first['items']}
    assert first['items'][0]['after'] == {'session_revoked': True}
    assert client.get(path, headers=admin, params={'start': (now - timedelta(days=91)).isoformat()}).status_code == 422
    assert client.get(path, headers=admin, params={'start': '2027-01-01T00:00:00'}).status_code == 422
