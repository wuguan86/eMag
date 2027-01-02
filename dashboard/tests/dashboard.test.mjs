import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, apiPath, createApi, requestError } from '../src/api.ts';
import { beijingInputToUtc, formatBeijingTime } from '../src/time.ts';

test('管理端以北京时间输入并显示 UTC 时间', () => {
  assert.equal(beijingInputToUtc('2027-01-02T00:05'), '2027-01-01T16:05:00.000Z');
  assert.equal(formatBeijingTime('2027-01-01T16:05:00Z'), '2027-01-02 00:05:00');
});

test('管理请求只携带当前 Bearer 会话并跳过浏览器缓存', async (context) => {
  context.mock.method(globalThis, 'fetch', (url, init) => {
    assert.equal(url, '/api/v1/admin/users/lookup');
    assert.equal(init.headers.get('Authorization'), 'Bearer test-session');
    assert.equal(init.credentials, 'include');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { by: 'phone', value: '+40123456789' });
    return Promise.resolve(Response.json({ masked_phone: '***6789' }));
  });
  const data = await createApi('test-session')(apiPath('/users/lookup'), {
    body: { by: 'phone', value: '+40123456789' },
  });
  assert.deepEqual(data, { masked_phone: '***6789' });
});

test('受保护请求被拒绝时区分过期和权限不足', async (context) => {
  let expired = 0;
  let status = 403;
  context.mock.method(globalThis, 'fetch', () =>
    Promise.resolve(Response.json({ detail: status === 403 ? '当前账号无管理权限。' : '会话已失效。' }, { status })));
  const api = createApi('test-session', () => { expired += 1; });
  await assert.rejects(api(apiPath('/overview')), (error) => error instanceof ApiError
    && error.status === 403 && requestError(error) === '当前账号无管理权限。');
  assert.equal(expired, 0);
  status = 401;
  await assert.rejects(api(apiPath('/overview')), { status: 401 });
  assert.equal(expired, 1);
});

test('Cookie 会话写请求携带 CSRF 令牌', async (context) => {
  const originalDocument = globalThis.document;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { cookie: 'emag_admin_csrf=test-csrf-token' },
  });
  context.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
  });
  context.mock.method(globalThis, 'fetch', (_url, init) => {
    assert.equal(init.credentials, 'include');
    assert.equal(init.headers.get('Authorization'), null);
    assert.equal(init.headers.get('X-CSRF-Token'), 'test-csrf-token');
    return Promise.resolve(Response.json({ ok: true }));
  });
  assert.deepEqual(await createApi()('/api/v1/admin/auth/logout', { body: {} }), { ok: true });
});

test('退出接口的 204 响应无需读取 JSON', async (context) => {
  context.mock.method(globalThis, 'fetch', () =>
    Promise.resolve(new Response(null, { status: 204, headers: { 'Content-Type': 'application/json' } })));
  await createApi('test-session')(apiPath('/auth/logout'), { body: {} });
});
