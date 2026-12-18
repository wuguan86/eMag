import type { EmagCurrency, EmagPrice } from '../types';

const currencySuffix = /\s*(lei|ron|лв\.?|bgn|ft|huf|eur|€)$/iu;
export const emagCurrencyPattern = /(?:lei|ron|лв\.?|bgn|ft|huf|eur|€)/.source;
const currencyAliases: Record<string, EmagCurrency> = {
  lei: 'RON', ron: 'RON', 'лв': 'BGN', 'лв.': 'BGN', bgn: 'BGN', ft: 'HUF', huf: 'HUF', eur: 'EUR', '€': 'EUR',
};

function priceCurrency(raw: string | null | undefined): EmagCurrency | undefined {
  return raw ? currencyAliases[raw.trim().toLowerCase()] : undefined;
}

export function parseEmagPrice(text: string, fallbackCurrency: EmagCurrency = 'RON'): EmagPrice | null {
  const trimmed = text.trim();
  const suffix = currencySuffix.exec(trimmed);
  const currency = priceCurrency(suffix?.[1]) ?? fallbackCurrency;
  const amountText = (suffix ? trimmed.slice(0, suffix.index) : trimmed).replace(/[\u00a0\u202f]/g, ' ');
  let normalized: string;
  if (/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d{1,2})?$/.test(amountText)) {
    normalized = amountText.replace(/[. ]/g, '').replace(',', '.');
  } else if (/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)\.\d{1,2}$/.test(amountText)) {
    // 保留结构化数据中的点号小数，以及已有调用方支持的英文分组格式。
    normalized = amountText.replace(/[, ]/g, '');
  } else return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? { amount, currency } : null;
}

export function parseRonPrice(text: string): number | null {
  const price = parseEmagPrice(text);
  return price?.currency === 'RON' ? price.amount : null;
}

export function parseElementPrice(element: Element, fallbackCurrency: EmagCurrency = 'RON'): EmagPrice | null {
  const text = element.textContent?.trim() ?? '';
  const currency = priceCurrency(element.getAttribute('data-currency') ?? element.getAttribute('data-price-currency'))
    ?? priceCurrency(currencySuffix.exec(text)?.[1]) ?? fallbackCurrency;
  for (const attribute of ['content', 'data-current-price', 'data-price', 'data-offer-price']) {
    const semantic = element.getAttribute(attribute);
    const parsed = semantic && parseEmagPrice(semantic, currency);
    if (parsed) return parsed;
  }
  const fractional = element.querySelector('sup, [data-price-decimals], .price-decimals');
  if (!fractional) return parseEmagPrice(text, currency);
  // 站点把分值放在上标中，需先读取整数部分再拼回分值。
  const cents = fractional.textContent?.trim().replace(/^[.,]\s*/, '');
  if (!cents || !/^\d{1,2}$/.test(cents)) return parseEmagPrice(text, currency);
  const copy = element.cloneNode(true) as Element;
  copy.querySelector('sup, [data-price-decimals], .price-decimals')?.remove();
  const integer = parseEmagPrice(copy.textContent ?? '', currency);
  return integer && Number.isInteger(integer.amount)
    ? { ...integer, amount: integer.amount + Number(cents.padEnd(2, '0')) / 100 } : parseEmagPrice(text, currency);
}
