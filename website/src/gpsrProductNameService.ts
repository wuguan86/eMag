import type { LocalizedText, ProductNameLanguage } from '../../plugin/src/types';
import { containsChinese, isProductNameLanguage } from '../../plugin/src/utils/productNameSource';
import { labelNameLimit, productTitleLimit, readLabelName, readTranslatedNames } from '../../plugin/src/utils/gpsrNameProtocol';
import { readAccountCsrfToken } from './accountCsrf';

const serviceErrors: Record<number, string> = {
  401: '请登录账号后使用三语翻译。',
  403: '当前会员不包含三语翻译权益。',
  422: '品名或原文语言无效，请检查后重试。',
  429: '品名服务请求过于频繁，请稍后重试。',
  504: '品名服务响应超时，请稍后重试。',
};

async function requestNameService<T>(operation: 'refine' | 'translate', name: string, sourceLanguage: ProductNameLanguage | null): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (operation === 'translate') {
    headers['Idempotency-Key'] = crypto.randomUUID();
    headers['X-CSRF-Token'] = readAccountCsrfToken();
  }
  let response: Response;
  try {
    response = await fetch(`/api/v1/gpsr/names/${operation}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name, sourceLanguage }),
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') throw new Error('品名服务响应超时，请稍后重试。');
    throw new Error('无法连接品名服务，请检查网络后重试。');
  }
  if (!response.ok) throw new Error(serviceErrors[response.status] ?? `${operation === 'refine' ? '提炼' : '翻译'}服务暂不可用，请稍后重试。`);
  return await response.json() as T;
}

export async function refineWebsiteProductName(name: string, sourceLanguage: ProductNameLanguage | ''): Promise<string> {
  const normalized = name.trim();
  if (!normalized) throw new Error('请先填写商品原始品名。');
  if (normalized.length > productTitleLimit) throw new Error(`商品原始品名超过 ${productTitleLimit} 字符，请编辑原文或手填短品名。`);
  const data = await requestNameService<{ name?: unknown }>('refine', normalized, sourceLanguage || null);
  const refined = readLabelName(data.name);
  if (!refined) throw new Error('提炼结果格式无效，请重试。');
  return refined;
}

export async function translateWebsiteProductName(name: string, sourceLanguage: ProductNameLanguage | ''): Promise<LocalizedText> {
  const normalized = name.trim();
  if (!normalized) throw new Error('请先填写商品原始品名或短品名。');
  if (normalized.length > labelNameLimit) throw new Error(`待翻译品名超过 ${labelNameLimit} 字符，请先填写短品名。`);
  if (!readLabelName(normalized)) throw new Error('请先填写单行短品名。');
  if (!isProductNameLanguage(sourceLanguage) || (sourceLanguage === 'zh-CN' && !containsChinese(normalized))) {
    throw new Error('请确认并选择正确的原文语言。');
  }
  const translated = readTranslatedNames(await requestNameService<unknown>('translate', normalized, sourceLanguage));
  if (!translated) throw new Error('翻译结果格式无效，请重试。');
  return translated;
}
