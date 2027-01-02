import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.auth.security import issue_session
from app.database import Base
from app.main import create_app
from app.memberships.routes import period_bounds
from app.models import AuthSession, Membership, MembershipPlanVersion, QuotaAccount, QuotaLedger, User
from app.quotas.routes import ReconcileRequest, reconcile_ledger
from app.settings import Settings


API = '/api/v1/gpsr/names'
SETTINGS = Settings('https://model.example/v1', 'test-model', 'model-test-key')
NAMES = {'zh': '女士罗纹吊带背心', 'ro': 'Maiou reiat cu bretele', 'bg': 'Рипсен потник с презрамки', 'hu': 'Bordázott pántos trikó'}


def make_client(handler):
    database_file = tempfile.NamedTemporaryFile(suffix='.sqlite3', delete=False)
    database_file.close()
    database_path = Path(database_file.name)
    database_url = f'sqlite:///{database_path.as_posix()}'
    engine = create_engine(database_url)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    user_id = str(uuid4())
    token, token_hash, expires_at = issue_session(user_id)
    now = datetime.now(timezone.utc)
    with factory() as session:
        plan = MembershipPlanVersion(id=str(uuid4()), plan_code='pro', version=1, name='专业版',
            entitlements={'gpsr_translate': {'monthly_limit': 100}}, is_published=True,
            published_at=now, created_by=user_id)
        session.add_all([User(id=user_id, role='member', phone='+40123456789', is_active=True),
            AuthSession(id=str(uuid4()), user_id=user_id, token_hash=token_hash, expires_at=expires_at),
            plan, Membership(id=str(uuid4()), user_id=user_id, plan_version_id=plan.id,
                plan_snapshot={'plan_code': 'pro', 'version': 1, 'name': '专业版',
                               'entitlements': {'gpsr_translate': {'monthly_limit': 100}}},
                source='gift', starts_at=now - timedelta(minutes=1),
                expires_at=now + timedelta(days=30), status='active')])
        session.commit()
    settings = Settings(SETTINGS.model_base_url, SETTINGS.model_name, SETTINGS.model_api_key,
                        database_url=database_url)
    client = TestClient(create_app(settings, model_transport=httpx.MockTransport(handler)),
                        headers={'Authorization': f'Bearer {token}', 'Idempotency-Key': 'test-translation-default'})
    client.factory = factory
    return client


def model_response(content):
    return httpx.Response(200, json={'choices': [{'message': {'content': json.dumps(content, ensure_ascii=False)}}]})


def test_refine_forwards_name_and_language_with_server_credentials():
    name = '80-200斤吊带螺纹背心女大码修身外穿内搭打底衫无袖薄厂家直销'

    def handler(request):
        assert request.url == 'https://model.example/v1/chat/completions'
        assert request.headers['Authorization'] == 'Bearer model-test-key'
        body = json.loads(request.content)
        assert body['model'] == 'test-model'
        assert json.loads(body['messages'][-1]['content']) == {'name': name, 'sourceLanguage': None}
        return model_response({'name': NAMES['zh']})

    with make_client(handler) as client:
        response = client.post(f'{API}/refine', json={'name': name, 'sourceLanguage': None})
    assert response.status_code == 200
    assert response.json() == {'name': NAMES['zh']}


def test_refine_is_anonymous_and_rate_limited_by_source_ip():
    calls = []

    def handler(_request):
        calls.append(1)
        return model_response({'name': NAMES['zh']})

    with make_client(handler) as client:
        responses = [client.post(f'{API}/refine', json={'name': '背心'}) for _ in range(6)]
    assert [response.status_code for response in responses] == [200, 200, 200, 200, 200, 429]
    assert responses[-1].json()['code'] == 'rate_limited'
    assert len(calls) == 5


def test_translation_requires_session_and_returns_stable_auth_error_code():
    with make_client(lambda _: pytest.fail('匿名翻译不得调用模型')) as client:
        client.headers.pop('Authorization')
        response = client.post(f'{API}/translate', headers={'Idempotency-Key': 'anonymous-translation-01'},
                               json={'name': 'Vest', 'sourceLanguage': 'en'})
    assert response.status_code == 401
    assert response.json()['code'] == 'auth_required'


def test_translation_is_limited_by_user_before_model_call():
    calls = []

    def handler(_request):
        calls.append(1)
        return model_response(NAMES)

    with make_client(handler) as client:
        responses = [client.post(f'{API}/translate', headers={
            'Idempotency-Key': f'user-rate-limit-{index:04d}',
        }, json={'name': 'Vest', 'sourceLanguage': 'en'}) for index in range(11)]
    assert [response.status_code for response in responses] == [200] * 10 + [429]
    assert responses[-1].json()['code'] == 'rate_limited'
    assert len(calls) == 10


def test_translate_calls_model_once_and_reuses_original_for_source_target():
    requests = []

    def handler(request):
        requests.append(request)
        return model_response({key: value for key, value in NAMES.items() if key != 'ro'})

    with make_client(handler) as client:
        response = client.post(f'{API}/translate', headers={'Idempotency-Key': 'test-translation-0001',
                                                            'X-Client-Version': '1.2.0'},
                               json={'name': '  Maiou de damă  ', 'sourceLanguage': 'ro'})
        replay = client.post(f'{API}/translate', headers={'Idempotency-Key': 'test-translation-0001'},
                             json={'name': '  Maiou de damă  ', 'sourceLanguage': 'ro'})
        conflict = client.post(f'{API}/translate', headers={'Idempotency-Key': 'test-translation-0001'},
                               json={'name': 'Different input uses the same task key', 'sourceLanguage': 'en'})
    assert len(requests) == 1
    assert response.status_code == 200
    assert response.json() == {**NAMES, 'ro': 'Maiou de damă'}
    assert replay.status_code == 200
    assert replay.json() == response.json()
    assert conflict.status_code == 409


def test_translation_version_log_excludes_name_and_request_identifier(tmp_path, monkeypatch):
    monkeypatch.setenv('SERVICE_LOG_DIRECTORY', str(tmp_path))
    request_id = 'version-log-request-0001'
    private_name = 'Private sample product title for logging'
    with make_client(lambda _: model_response(NAMES)) as client:
        response = client.post(f'{API}/translate', headers={
            'Idempotency-Key': request_id, 'X-Client-Version': '1.2.0',
        }, json={'name': private_name, 'sourceLanguage': 'en'})
    assert response.status_code == 200
    logs = '\n'.join(path.read_text(encoding='utf-8') for path in tmp_path.glob('gpsr-*.log'))
    assert 'GPSR 翻译客户端版本调用，版本 1.2.0。' in logs
    assert private_name not in logs
    assert request_id not in logs


def test_translation_settlement_preserves_concurrent_admin_reconciliation():
    admin_id, pending_id, account_id = (str(uuid4()) for _ in range(3))

    def handler(_request):
        with client.factory() as session:
            reconcile_ledger(session, session.get(QuotaLedger, pending_id), session.get(User, admin_id),
                             ReconcileRequest(status='success', reason='确认上次翻译结果'))
        return model_response(NAMES)

    with make_client(handler) as client:
        with client.factory() as session:
            member = session.scalar(select(User).where(User.role == 'member'))
            start, end = period_bounds(datetime.now(timezone.utc))
            session.add_all([
                User(id=admin_id, role='admin'),
                QuotaAccount(id=account_id, user_id=member.id, entitlement_key='gpsr_translate',
                             period_start=start, period_end=end, allowance=100, reserved=1, consumed=0),
                QuotaLedger(id=pending_id, account_id=account_id, user_id=member.id, entitlement_key='gpsr_translate',
                            request_id='previous-pending-translation', status='pending_review', units=1),
            ])
            session.commit()
        reply = client.post(f'{API}/translate', json={'name': 'Vest', 'sourceLanguage': 'en'})
        assert reply.status_code == 200
        with client.factory() as session:
            account = session.get(QuotaAccount, account_id)
            assert (account.reserved, account.consumed) == (0, 2)


def test_chinese_translation_uses_mt_options_without_thinking(monkeypatch):
    monkeypatch.setenv('LLM_BASE_URL', SETTINGS.model_base_url)
    monkeypatch.setenv('LLM_MODEL', SETTINGS.model_name)
    monkeypatch.setenv('LLM_API_KEY', SETTINGS.model_api_key)
    def handler(request):
        body = json.loads(request.content)
        assert body['model'] == 'qwen-mt-flash'
        assert body['temperature'] == 0
        assert 'top_p' not in body
        assert 'enable_thinking' not in body
        assert len(body['messages']) == 1
        assert body['messages'][0]['role'] == 'user'
        assert body['translation_options']['source_lang'] == 'Chinese'
        translated = {'Romanian': NAMES['ro'], 'Bulgarian': NAMES['bg'],
                      'Hungarian': NAMES['hu']}[body['translation_options']['target_lang']]
        return httpx.Response(200, json={'choices': [{'message': {'content': translated}}]})

    with make_client(handler) as client:
        response = client.post(f'{API}/translate', headers={'Idempotency-Key': 'test-translation-0002'},
                               json={'name': NAMES['zh'], 'sourceLanguage': 'zh-CN'})

    assert response.status_code == 200
    assert response.json() == NAMES


def test_translation_normalizes_romanian_and_rejects_invalid_outputs():
    from app.model import ModelError, NameModel

    assert NameModel.normalize_translation('  „Cafetieră de cafea”  ', 'ro') == 'Cafetieră de cafea'
    assert NameModel.normalize_translation('Cafea cu şurub şi ţeavă', 'ro') == 'Cafea cu șurub și țeavă'
    with pytest.raises(ModelError):
        NameModel.normalize_translation('Coffee machine', 'bg')
    with pytest.raises(ModelError):
        NameModel.normalize_translation('咖啡机', 'ro')
    with pytest.raises(ModelError):
        NameModel.normalize_translation('Aparat de cafea. Este o alegere excelentă.', 'ro')


def test_health_anonymous_access_and_invalid_inputs_do_not_call_model():
    def handler(_request):
        pytest.fail('无效请求不应调用模型')

    with make_client(handler) as client:
        assert client.get('/health').json() == {'status': 'ok'}
        valid = {'name': '背心', 'sourceLanguage': 'zh-CN'}
        for route, invalid in [('translate', {**valid, 'sourceLanguage': None}),
                               ('translate', {**valid, 'sourceLanguage': 'fr'}),
                               ('translate', {**valid, 'name': '衣' * 161}),
                               ('translate', {**valid, 'name': 'Vest'}),
                               ('translate', {**valid, 'url': 'https://example.com'}),
                               ('refine', {**valid, 'name': '衣' * 2001}),
                               ('refine', {**valid, 'name': '  '})]:
            response = client.post(f'{API}/{route}', json=invalid)
            assert response.status_code == 422
            assert response.json()['code'] == 'invalid_input'
            assert set(response.json()) == {'code', 'detail'}


@pytest.mark.parametrize(('status', 'expected'), [(429, 429), (401, 502), (500, 502)])
def test_maps_upstream_status_to_safe_error(status, expected):
    with make_client(lambda _: httpx.Response(status, text='private upstream error')) as client:
        response = client.post(f'{API}/refine', json={'name': '背心', 'sourceLanguage': 'zh-CN'})
    assert response.status_code == expected
    assert 'private upstream error' not in response.text


def test_maps_model_timeout():
    def handler(request):
        raise httpx.ReadTimeout('private upstream error', request=request)

    with make_client(handler) as client:
        response = client.post(f'{API}/refine', json={'name': '背心', 'sourceLanguage': None})
    assert response.status_code == 504


@pytest.mark.parametrize('content', [{}, {'ro': 'Maiou'}, {**NAMES, 'hu': ' '}, {**NAMES, 'hu': 'a' * 161}, {**NAMES, 'zh': 'Vest'}])
def test_rejects_incomplete_or_invalid_model_output(content):
    with make_client(lambda _: model_response(content)) as client:
        response = client.post(f'{API}/translate', json={'name': 'Vest', 'sourceLanguage': 'en'})
    assert response.status_code == 502


@pytest.mark.parametrize(('language', 'source_key'), [('zh-CN', 'zh'), ('bg', 'bg'), ('hu', 'hu'), ('en', None)])
def test_translates_each_supported_language_and_preserves_source(language, source_key):
    original = NAMES[source_key] if source_key else 'Ribbed camisole'
    content = {key: value for key, value in NAMES.items() if key != source_key}
    if language == 'zh-CN':
        def handler(request):
            target = json.loads(request.content)['translation_options']['target_lang']
            key = {'Romanian': 'ro', 'Bulgarian': 'bg', 'Hungarian': 'hu'}[target]
            return httpx.Response(200, json={'choices': [{'message': {'content': NAMES[key]}}]})
    else:
        handler = lambda _: model_response(content)
    with make_client(handler) as client:
        response = client.post(f'{API}/translate', json={'name': original, 'sourceLanguage': language})
    assert response.status_code == 200
    assert response.json() == NAMES


@pytest.mark.parametrize('content', [None, '', 'not json', '[]', '{"name": 5}'])
def test_rejects_malformed_model_response(content):
    upstream = {'choices': [{'message': {'content': content}}]}
    with make_client(lambda _: httpx.Response(200, json=upstream)) as client:
        response = client.post(f'{API}/refine', json={'name': '背心'})
    assert response.status_code == 502


def test_accepts_fenced_model_json_and_rejects_multiline_name():
    fence = chr(96) * 3
    content = fence + 'json\n{"name":"女士背心"}\n' + fence
    upstream = {'choices': [{'message': {'content': content}}]}
    with make_client(lambda _: httpx.Response(200, json=upstream)) as client:
        assert client.post(f'{API}/refine', json={'name': '背心'}).json() == {'name': '女士背心'}
    with make_client(lambda _: model_response({'name': '女士\n背心'})) as client:
        assert client.post(f'{API}/refine', json={'name': '背心'}).status_code == 502


def test_config_requires_all_values_and_keeps_credentials_out_of_repr(monkeypatch):
    values = {'LLM_BASE_URL': SETTINGS.model_base_url, 'LLM_MODEL': SETTINGS.model_name,
              'LLM_API_KEY': SETTINGS.model_api_key}
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv('GPSR_API_TOKEN', raising=False)
    monkeypatch.delenv('LLM_ENABLE_THINKING', raising=False)
    loaded = Settings.from_environment()
    assert loaded == SETTINGS
    assert SETTINGS.model_api_key not in repr(loaded)
    monkeypatch.delenv('LLM_API_KEY')
    with pytest.raises(RuntimeError, match='LLM_API_KEY'):
        Settings.from_environment()


def test_config_rejects_invalid_thinking_option(monkeypatch):
    monkeypatch.setenv('LLM_BASE_URL', SETTINGS.model_base_url)
    monkeypatch.setenv('LLM_MODEL', SETTINGS.model_name)
    monkeypatch.setenv('LLM_API_KEY', SETTINGS.model_api_key)
    monkeypatch.setenv('LLM_ENABLE_THINKING', 'disabled')

    with pytest.raises(RuntimeError, match='LLM_ENABLE_THINKING'):
        Settings.from_environment()
