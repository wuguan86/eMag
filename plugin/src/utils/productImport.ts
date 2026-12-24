import type { GpsrLabelDraft, ProductNameSource, ProductSnapshot } from '../types';
import { match1688Material } from './gpsrMaterials';
import { containsChinese } from './productNameSource';
import { read1688Offer } from './read1688Offer';
import { emagMarketFromUrl } from './emagMarket';

type Imported1688Fields = {
  material: GpsrLabelDraft['material'];
  model: string;
  productSize: string;
};

const hosts1688 = new Set(['detail.1688.com', 'www.1688.com']);

export async function readCurrent1688Skus(): Promise<string[]> {
  if (!globalThis.chrome?.tabs || !globalThis.chrome.scripting) throw new Error('请在 1688 商品详情页使用“追加当前规格”。');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url) throw new Error('未找到当前 1688 商品标签页。');
  let page: URL;
  try { page = new URL(tab.url); }
  catch { throw new Error('请在 1688 商品详情页使用“追加当前规格”。'); }
  if (!hosts1688.has(page.hostname) || !/^\/offer\/\d+\.html$/.test(page.pathname)) {
    throw new Error('请在 1688 商品详情页使用“追加当前规格”。');
  }
  const [result] = await chrome.scripting.executeScript<[], ReturnType<typeof read1688Offer>>({ target: { tabId: tab.id }, func: read1688Offer });
  const skus = result?.result?.skus ?? [];
  if (!skus.length) throw new Error('当前 1688 页面没有可追加的规格，请确认商品规格已加载。');
  return skus;
}

function titleFromPage(): string {
  return document.querySelector('h1')?.textContent?.trim() || document.title.trim();
}

function importedName(text: string, url: string): ProductNameSource {
  const market = emagMarketFromUrl(url);
  const language = market ? ({ RO: 'ro', BG: 'bg', HU: 'hu' } as const)[market] : '';
  return { text, language: containsChinese(text) ? 'zh-CN' : language };
}

export async function readCurrentProduct(product: ProductSnapshot | null): Promise<{
  source: ProductNameSource;
  fields?: Imported1688Fields;
  skus?: string[];
}> {
  if (product?.title?.trim()) return { source: importedName(product.title.trim(), product.url) };
  if (!globalThis.chrome?.tabs || !globalThis.chrome.scripting) throw new Error('请在 eMAG 或 1688 商品页打开插件后导入。');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('未找到当前商品标签页。');
  if (!tab.url) throw new Error('请先打开商品详情页。如果已在详情页，请点击浏览器工具栏的 eMAG 卖家工具箱图标后重试。');

  let page: URL;
  try { page = new URL(tab.url); }
  catch { throw new Error('请在 eMAG 或 1688 商品页打开插件后导入。'); }
  const isEmag = emagMarketFromUrl(page.href) !== null;
  if (!isEmag && (!hosts1688.has(page.hostname) || !/^\/offer\/\d+\.html$/.test(page.pathname))) {
    throw new Error('请在 eMAG 或 1688 商品页打开插件后导入。');
  }

  if (isEmag) {
    try {
      const snapshot = await chrome.tabs.sendMessage(tab.id, { type: 'GET_PRODUCT_SNAPSHOT' }) as ProductSnapshot | null;
      if (snapshot?.title?.trim()) return { source: importedName(snapshot.title.trim(), tab.url) };
    } catch { /* 页面未注入或暂未解析时，继续读取当前标题。 */ }
  }

  const [result] = await chrome.scripting.executeScript<[], string | ReturnType<typeof read1688Offer>>({
    target: { tabId: tab.id },
    func: isEmag ? titleFromPage : read1688Offer,
  });
  const parsed = result?.result;
  const title = (typeof parsed === 'string' ? parsed : parsed?.title)?.trim();
  if (!title) throw new Error('当前商品页面没有可导入的标题。');
  const source = importedName(title, tab.url);
  if (isEmag) return { source };
  const attributes = typeof parsed === 'object' ? parsed.attributes : [];
  console.debug('[1688 商品导入] 已解析属性键值', attributes);
  return {
    source,
    fields: {
      material: match1688Material(attributes),
      model: attributeValue(attributes, /^(?:货号|型号|产品编号|产品型号|款号)$/),
      productSize: attributeValue(attributes, /^(?:产品尺寸|尺寸规格|包装尺寸|尺寸)$/),
    },
    ...(typeof parsed === 'object' && parsed.skus?.length ? { skus: parsed.skus } : {}),
  };
}

function attributeValue(attributes: readonly (readonly [string, string])[], acceptedLabel: RegExp): string {
  const match = attributes.find(([label, value]) => acceptedLabel.test(label.replace(/[\s:：]/g, '')) && value.trim());
  return match?.[1].trim() ?? '';
}
