import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeGpsrApiOrigin } from '../src/config/gpsrApi';
import { normalizeAccountApiOrigin } from '../src/config/accountApi';
import { refineProductName, translateProductName } from '../src/utils/gpsrTranslation';
import { handleGpsrNameRequest } from '../src/utils/gpsrTranslationProxy';
import { readLabelName } from '../src/utils/gpsrNameProtocol';

const names = { zh: '女士滑雪服', ro: 'Salopetă de schi', bg: 'Дамски ски костюм', hu: 'Női síruha' };
const origin = 'https://gpsr.example.com';
const accountOrigin = 'https://account.example.com';
const translation = { type: 'TRANSLATE_GPSR_NAME', name: names.ro, sourceLanguage: 'ro' };

function service(request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(names))) {
  vi.stubGlobal('chrome', { storage: { session: {
    setAccessLevel: vi.fn(), get: vi.fn().mockResolvedValue({ 'emag.account.session': 'test-session-token' }),
  } } });
  return { origin, accountOrigin, request };
}

afterEach(() => vi.unstubAllGlobals());

describe('GPSR 品名服务', () => {
  it('通过扩展后台发起单次翻译并获得完整结果', async () => {
    const options = service();
    const sendMessage = vi.fn((message: unknown) => handleGpsrNameRequest(message, options));
    vi.stubGlobal('chrome', { runtime: { sendMessage }, storage: { session: {
      setAccessLevel: vi.fn(), get: vi.fn().mockResolvedValue({ 'emag.account.session': 'test-session-token' }),
    } } });
    await expect(translateProductName(` ${names.ro} `, 'ro')).resolves.toEqual(names);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(translation);
    expect(options.request).toHaveBeenCalledTimes(1);
    const [url, request] = options.request.mock.calls[0];
    expect(String(url)).toBe(`${accountOrigin}/api/v1/gpsr/names/translate`);
    expect(JSON.parse(String(request?.body))).toEqual({ name: names.ro, sourceLanguage: 'ro' });
    expect(request?.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(request?.headers).toMatchObject({ Authorization: 'Bearer test-session-token' });
    expect(request?.headers).toHaveProperty('X-Client-Version', 'unknown');
    expect(request?.headers).toHaveProperty('Idempotency-Key');
    expect(request?.redirect).toBe('error');
  });

  it('无需令牌即可提炼完整标题', async () => {
    const options = service(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ name: '女士罗纹吊带背心' })));
    vi.stubGlobal('chrome', { runtime: { sendMessage: (message: unknown) => handleGpsrNameRequest(message, options) } });
    const title = '女士吊带背心，厂家直销'.repeat(20);
    await expect(refineProductName(title, '')).resolves.toBe('女士罗纹吊带背心');
    const [url, request] = options.request.mock.calls[0];
    expect(String(url)).toBe(`${origin}/api/v1/gpsr/names/refine`);
    expect(JSON.parse(String(request?.body))).toEqual({ name: title, sourceLanguage: null });
  });

  it('账号服务未单独配置时使用品名服务处理翻译', async () => {
    const options = service();
    options.accountOrigin = '';
    await expect(handleGpsrNameRequest(translation, options)).resolves.toMatchObject({ ok: true });
    expect(String(options.request.mock.calls[0][0])).toBe(`${origin}/api/v1/gpsr/names/translate`);
  });

  it('缺少语言或输入过长时避免发送请求', async () => {
    const sendMessage = vi.fn();
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    await expect(translateProductName('Vest', '')).rejects.toThrow('原文语言');
    await expect(translateProductName('Vest', 'zh-CN')).rejects.toThrow('原文语言');
    await expect(translateProductName('衣'.repeat(161), 'zh-CN')).rejects.toThrow('短品名');
    await expect(refineProductName('衣'.repeat(2001), 'zh-CN')).rejects.toThrow('2000');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('扩展后台拒绝无效请求和缺少服务地址', async () => {
    const options = service();
    for (const request of [null, { ...translation, name: 'a'.repeat(161) }, { ...translation, sourceLanguage: 'de' }]) {
      await expect(handleGpsrNameRequest(request, options)).resolves.toMatchObject({ ok: false, error: '品名请求格式无效。' });
    }
    await expect(handleGpsrNameRequest(translation, { ...options, origin: '', accountOrigin: '' })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('服务地址') });
    expect(options.request).not.toHaveBeenCalled();
  });

  it.each([[401, '未认可当前扩展登录状态'], [403, '权益'], [429, '频繁'], [502, '暂不可用'], [504, '超时']])('将服务状态 %i 转换为用户提示', async (status, hint) => {
    const options = service(vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status })));
    await expect(handleGpsrNameRequest(translation, options)).resolves.toMatchObject({ ok: false, error: expect.stringContaining(hint) });
  });

  it('本机没有账号令牌时提示先登录，并且不发送翻译请求', async () => {
    const options = service();
    vi.stubGlobal('chrome', { storage: { session: {
      setAccessLevel: vi.fn(), get: vi.fn().mockResolvedValue({ 'emag.account.session': '' }),
    } } });
    await expect(handleGpsrNameRequest(translation, options)).resolves.toMatchObject({
      ok: false, error: '请登录账号后使用三语翻译。',
    });
    expect(options.request).not.toHaveBeenCalled();
  });

  it('按服务端错误码区分额度不足与结果待核实', async () => {
    const quota = service(vi.fn<typeof fetch>().mockResolvedValue(Response.json(
      { code: 'quota_exhausted', detail: '本周期额度已用完。' }, { status: 429 },
    )));
    await expect(handleGpsrNameRequest(translation, quota)).resolves.toMatchObject({
      ok: false, error: '本周期三语翻译额度已用完。',
    });
    const pending = service(vi.fn<typeof fetch>().mockResolvedValue(Response.json(
      { code: 'result_pending_review', detail: '等待核实。' }, { status: 409 },
    )));
    await expect(handleGpsrNameRequest(translation, pending)).resolves.toMatchObject({
      ok: false, error: expect.stringContaining('正在核实'),
    });
  });

  it('拒绝不完整译文', async () => {
    const options = service(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ zh: names.zh, ro: names.ro })));
    await expect(handleGpsrNameRequest(translation, options)).resolves.toMatchObject({ ok: false, error: expect.stringContaining('结果格式') });
  });

  it('只接受受信任协议的服务根地址', () => {
    expect(normalizeGpsrApiOrigin(' https://gpsr.example.com/ ')).toBe(origin);
    expect(normalizeGpsrApiOrigin('http://127.0.0.1:8000')).toBe('http://127.0.0.1:8000');
    expect(() => normalizeGpsrApiOrigin('http://gpsr.example.com')).toThrow();
    expect(() => normalizeGpsrApiOrigin('https://gpsr.example.com/api')).toThrow();
  });

  it('账号服务只允许 HTTPS 或本地回环 HTTP 根地址', () => {
    expect(normalizeAccountApiOrigin('https://emag.toutouapp.cn')).toBe('https://emag.toutouapp.cn');
    expect(normalizeAccountApiOrigin('http://127.0.0.1:8000')).toBe('http://127.0.0.1:8000');
    expect(normalizeAccountApiOrigin('http://localhost:8000')).toBe('http://localhost:8000');
    expect(() => normalizeAccountApiOrigin('http://emag.toutouapp.cn')).toThrow();
    expect(() => normalizeAccountApiOrigin('http://192.168.1.5:8000')).toThrow();
  });

  it('使用 Chrome 120 已支持的 URL 构造函数解析服务地址', () => {
    vi.spyOn(URL, 'parse').mockImplementation(() => { throw new Error('旧版浏览器无此方法'); });
    expect(normalizeGpsrApiOrigin(origin)).toBe(origin);
    expect(() => normalizeGpsrApiOrigin('invalid url')).toThrow('品名服务地址');
  });

  it('单行品名允许英文字母并拒绝内部换行', () => {
    expect(readLabelName('Wireless headphones')).toBe('Wireless headphones');
    expect(readLabelName(['商品', '品名'].join(String.fromCharCode(10)))).toBeNull();
  });
});
