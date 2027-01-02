import { normalizeGpsrApiOrigin } from '../config/gpsrApi';
import { asRecord, productTitleLimit, readLabelName, readTranslatedNames, type GpsrNameResponse } from './gpsrNameProtocol';
import { containsChinese, isProductNameLanguage } from './productNameSource';

interface GpsrServiceOptions {
  origin: string;
  accountOrigin: string;
  request: typeof fetch;
}

const fail = (error: string): GpsrNameResponse => ({ ok: false, error });

const serviceOptions: GpsrServiceOptions = {
  origin: normalizeGpsrApiOrigin(import.meta.env.VITE_GPSR_API_ORIGIN),
  accountOrigin: import.meta.env.VITE_ACCOUNT_API_ORIGIN?.trim() ?? '',
  request: (input, options) => fetch(input, options),
};

const serviceErrors: Record<number, string> = {
  401: '翻译服务未认可当前扩展登录状态，请退出此设备后重新登录。',
  403: '当前会员不包含三语翻译权益。',
  422: '品名或原文语言无效，请检查后重试。',
  429: '品名服务请求过于频繁，请稍后重试。',
  504: '品名服务响应超时，请稍后重试。',
  503: '品名服务繁忙，请稍后重试。',
};

const codedServiceErrors: Record<string, string> = {
  auth_required: '登录状态已失效，请重新登录后继续翻译。',
  entitlement_required: '当前会员不包含三语翻译权益。',
  quota_exhausted: '本周期三语翻译额度已用完。',
  rate_limited: '翻译请求过于频繁，请稍后重试。',
  result_pending_review: '本次翻译结果正在核实，请稍后重试。',
  request_conflict: '翻译任务状态冲突，请稍后查询原任务。',
  model_timeout: '模型请求超时，额度正在核实，请稍后查看。',
  model_unavailable: '模型服务暂不可用，请稍后重试。',
  service_unavailable: '品名服务暂不可用，请稍后重试。',
};

export async function handleGpsrNameRequest(message: unknown, options = serviceOptions): Promise<GpsrNameResponse> {
  const candidate = asRecord(message);
  const type = candidate?.type;
  const configError = '此版本尚未配置品名服务地址，请使用配置后的插件。';

  if (type !== 'REFINE_GPSR_NAME' && type !== 'TRANSLATE_GPSR_NAME') return fail('品名请求格式无效。');
  const refining = type === 'REFINE_GPSR_NAME';
  const name = typeof candidate?.name === 'string' ? candidate.name.trim() : '';
  const sourceLanguage = candidate?.sourceLanguage;
  if (!name || (refining ? name.length > productTitleLimit : !readLabelName(name))
    || (!isProductNameLanguage(sourceLanguage) && !(refining && sourceLanguage === null))
    || (!refining && sourceLanguage === 'zh-CN' && !containsChinese(name))) return fail('品名请求格式无效。');
  const serviceOrigin = refining ? options.origin : options.accountOrigin || options.origin;
  if (!serviceOrigin) return fail(configError);

  const unavailable = `${refining ? '提炼' : '翻译'}服务暂不可用，请稍后重试。`;
  try {
    const route = refining ? 'refine' : 'translate';
    const requestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!refining) {
      await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
      const stored = await chrome.storage.session.get('emag.account.session');
      const token = stored['emag.account.session'];
      if (typeof token !== 'string' || !token) return fail('请登录账号后使用三语翻译。');
      requestHeaders.Authorization = `Bearer ${token}`;
      requestHeaders['Idempotency-Key'] = crypto.randomUUID();
      requestHeaders['X-Client-Version'] = chrome.runtime?.getManifest?.().version ?? 'unknown';
    }
    const response = await options.request(new URL(`/api/v1/gpsr/names/${route}`, serviceOrigin), {
      method: 'POST', headers: requestHeaders,
      body: JSON.stringify({ name, sourceLanguage }), signal: AbortSignal.timeout(20_000),
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { code?: string };
      return fail((body.code && codedServiceErrors[body.code]) || serviceErrors[response.status] || unavailable);
    }
    const body: unknown = await response.json();
    const data = refining ? readLabelName(asRecord(body)?.name) : readTranslatedNames(body);
    if (!data) return fail(`${refining ? '提炼' : '翻译'}结果格式无效，请重试。`);
    return { ok: true, data: typeof data === 'string' ? { name: data } : data };
  } catch (error) {
    return fail(error instanceof DOMException && error.name === 'TimeoutError' ? serviceErrors[504] : unavailable);
  }
}
