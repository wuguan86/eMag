import type { EmagCurrency } from '../../types';
import { emagMarketFromUrl, marketCurrencies } from '../../utils/emagMarket';
import { parseElementPrice, parseEmagPrice } from '../../utils/price';
import { safeImageUrl } from '../../utils/productImage';
import { sellerLabel } from '../../utils/productOffers';
import { productIdFromUrl } from '../../utils/structuredProduct';
import { matchListingBrandCandidates, readListingBrands, type ListingBrand, type ListingBrandDictionary } from './listingBrands';
import { listingMarketFromUrl } from './listingRoute';
import type { ListingProduct } from './listingProduct';

export const cardSelector = '.card-item, .js-card-item, [data-product-card]';
const resultGrid = '#card_grid, .js-card-grid, [data-product-list], [data-test="product-list"]';
const hidden = '[hidden], [aria-hidden="true"], .hidden, template, [style*="display:none" i], [style*="display: none" i]';
const excluded = '.rec-card-item, [class*="recommend" i], [id*="recommend" i], [class*="carousel" i], [class*="shimmer" i], [class*="skeleton" i]';
const oldPrice = '.product-old-price, .old-price, [data-original-price], [data-old-price], del, s';
const installments = '[class*="installment" i], [class*="monthly-payment" i], [data-installment]';
const badgeSelector = '.badge, .label, .card-badge, [class*="badge" i], [class*="label" i], [data-promotion-label]';
const promotedSelector = '.promoted-badge, .label-promoted, .label-promovat, .badge-sponsored, [data-promoted], [data-sponsored]';
const geniusSelector = '.genius-badge, .label-genius, .badge-genius, .em-genius-text, [data-genius], [data-genius-eligible], img[alt="genius" i], img[src*="genius-logo" i], [aria-label="genius" i]';
const promotedText = /^(?:promovat(?:\s*[ⓘℹi])?|sponsorizat|sponsored|advertisement|реклама|hirdetés|szponzorált|promotált)$/iu;
const disabledFlag = /^(?:0|false|no)$/i;
const clean = (value?: string | null) => value?.replace(/\s+/g, ' ').trim() || null;

function nodes(card: Element, selector: string) {
  return [...card.querySelectorAll(selector)].filter((node) => !node.closest(hidden) && node.closest(cardSelector) === card);
}

function value(node: Element | undefined, ...attributes: string[]) {
  return attributes.map((attribute) => clean(node?.getAttribute(attribute))).find(Boolean) ?? clean(node?.textContent);
}

function readCardPayload(card: Element): Record<string, unknown> | null {
  // data-product 是卡片自带的 JSON 属性，只读取字段，页面脚本无需执行。
  const payload = card.getAttribute('data-product') ?? nodes(card, '[data-product]')[0]?.getAttribute('data-product');
  if (!payload) return null;
  try {
    const product: unknown = JSON.parse(payload);
    return product && typeof product === 'object' && !Array.isArray(product) ? product as Record<string, unknown> : null;
  } catch { return null; }
}

function payloadName(value: unknown): string | null {
  const name = value && typeof value === 'object' && 'name' in value ? value.name : value;
  return typeof name === 'string' ? clean(name) : null;
}

function parseDecimal(text: string | null, max: number) {
  if (!text || !/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const number = Number(text.replace(',', '.'));
  return number <= max ? number : null;
}

function parseReviewCount(text: string | null) {
  if (!text) return null;
  const match = /^(?:\(\s*)?(\d{1,3}(?:[., ]\d{3})+|\d+)(?:\s*\))?(?:\s+(?:de\s+)?(?:recenzi\p{L}*|review[\p{L}-]*|отзив\p{L}*|ревю\p{L}*|оценк\p{L}*|értékelés\p{L}*|vélemény\p{L}*))?$/iu.exec(text);
  const number = match ? Number(match[1].replace(/[., ]/g, '')) : NaN;
  return Number.isSafeInteger(number) ? number : null;
}

function readRating(card: Element) {
  const scoreNodes = nodes(card, '[data-rating-value], [data-rating], [itemprop="ratingValue"], .average-rating, .rating-text, .star-rating-text, .star-rating[aria-label]');
  const rating = parseDecimal(clean(card.getAttribute('data-rating-value') ?? card.getAttribute('data-rating')), 5)
    ?? scoreNodes.map((node) => {
      const scoreText = value(node, 'data-rating-value', 'data-rating', 'content', 'aria-label');
      return parseDecimal(/^(\d+(?:[.,]\d+)?)(?=$|\s|\(|★|⭐)/u.exec(scoreText ?? '')?.[1] ?? null, 5);
    }).find((score): score is number => score !== null) ?? null;
  const scoreText = scoreNodes.map((node) => value(node, 'data-rating-value', 'data-rating', 'content', 'aria-label'))
    .find((text) => text && /\(/u.test(text)) ?? '';
  const reviewNode = nodes(card, '[data-review-count], [itemprop="reviewCount"], [itemprop="ratingCount"], .review-count, .reviews-count, .rating-text span')[0];
  const reviewCount = parseReviewCount(clean(card.getAttribute('data-review-count')))
    ?? parseReviewCount(value(reviewNode, 'data-review-count', 'content'))
    ?? parseReviewCount(clean(/\([^)]*\)/.exec(scoreText ?? '')?.[0]));
  return { rating, reviewCount };
}

function readPrices(card: Element, currency: EmagCurrency) {
  const currencyLabel = clean(card.getAttribute('data-currency') ?? card.getAttribute('data-price-currency'));
  const cardCurrency = currencyLabel ? parseEmagPrice('0 ' + currencyLabel, currency)?.currency ?? currency : currency;
  const originalContainer = (node: Element) => {
    const container = node.closest(oldPrice);
    return container && container !== card && card.contains(container);
  };
  const read = (selector: string, fallback: EmagCurrency, accept: (node: Element) => boolean) =>
    nodes(card, selector).filter(accept).map((node) => parseElementPrice(node, fallback)).find(Boolean) ?? null;
  const current = read('.product-new-price, .product-price, [data-current-price], [itemprop="price"], [data-price]',
    cardCurrency, (node) => !originalContainer(node) && !node.closest(installments) && !node.querySelector(oldPrice))
    ?? parseEmagPrice(card.getAttribute('data-current-price') ?? card.getAttribute('data-price') ?? '', cardCurrency);
  const original = read('del, s, .product-old-price, .old-price', current?.currency ?? cardCurrency, (node) => !node.closest(installments))
    ?? parseEmagPrice(card.getAttribute('data-original-price') ?? card.getAttribute('data-old-price') ?? '', current?.currency ?? cardCurrency);
  const discountNode = nodes(card, '[data-discount], [data-discount-percent], .discount-percent, .discount-badge, .product-old-price .badge')[0];
  const discountText = card.getAttribute('data-discount-percent') ?? card.getAttribute('data-discount')
    ?? value(discountNode, 'data-discount-percent', 'data-discount');
  const discount = parseDecimal(clean(discountText?.replace(/^[−-]\s*/, '').replace(/\s*%$/, '')), 100)
    ?? (current && original && current.currency === original.currency && original.amount > current.amount
      ? Math.round((1 - current.amount / original.amount) * 1000) / 10 : null);
  return { price: current, originalPrice: original, discount };
}

function pseudoContent(node: Element, pseudo: '::before' | '::after') {
  const content = node.ownerDocument.defaultView?.getComputedStyle(node, pseudo).content;
  return content?.replace(/^(['"])([\s\S]*)\1$/u, '$2').replaceAll('\\A', ' ') ?? '';
}

function hasBadge(card: Element, attributes: readonly string[], selector: string, text: RegExp) {
  const flag = (node: Element) => attributes.map((attribute) => node.getAttribute(attribute)).find((entry) => entry !== null);
  const cardFlag = flag(card);
  if (cardFlag !== undefined) return !disabledFlag.test(cardFlag.trim());
  const candidates = [card, ...nodes(card, selector + ', ' + badgeSelector
    + ', [data-label-sef-name], .card-v2-badge-cmp-holder, .js-vcr-card-badge-placeholder')];
  return candidates.some((node) => {
    const candidateFlag = flag(node);
    if (candidateFlag !== undefined && disabledFlag.test(candidateFlag.trim())) return false;
    if (node !== card && node.matches(selector)) return true;
    const labels = [node.textContent, ...['data-promotion-label', 'aria-label', 'title'].map((attribute) => node.getAttribute(attribute))];
    if (labels.some((label) => text.test(clean(label) ?? ''))) return true;
    return attributes.some((attribute) => node.getAttribute(attribute) === 'true')
      || [pseudoContent(node, '::before'), pseudoContent(node, '::after')].some((label) => text.test(clean(label) ?? ''));
  });
}

function readSeller(card: Element, payload: Record<string, unknown> | null) {
  const sellerAttributes = ['data-seller-name', 'data-seller', 'data-vendor-name', 'data-vendor', 'data-offer-seller'];
  const sellerSelector = sellerAttributes.map((attribute) => '[' + attribute + ']').join(',')
    + ', .seller-name, .product-seller, .seller-info, [itemprop="seller"]';
  const sellerName = [
    ...sellerAttributes.map((attribute) => clean(card.getAttribute(attribute))),
    ...nodes(card, sellerSelector).map((node) => value(node.querySelector('[itemprop="name"]') ?? undefined, 'content')
      ?? value(node, ...sellerAttributes, 'content')),
    ...['seller_name', 'seller', 'vendor_name', 'vendor'].map((key) => payloadName(payload?.[key])),
  ].map((candidate) => sellerLabel(candidate?.replace(/^(?:v[âa]ndut(?:[ăa])?(?:\s+[șs]i\s+livrat)?\s+de|продавач|продава се от|forgalmazó|eladó|sold by)\s*:?\s+/iu, '')
    .replace(/\s+(?:[șs]i\s+)?livrat\s+de\b.*$/iu, '') ?? null))
    // 配送说明和卖家编号都不能证明销售方身份。
    .find((candidate) => candidate && !/^(?:\d+$|livrat|достав|szállít|fulfilled|delivered)/iu.test(candidate)) ?? null;
  const selfBadge = hasBadge(card, ['data-emag-seller'], '.emag-seller-badge, [data-emag-seller]', /^eMAG 自营$/i);
  const hasSelfFlag = card.hasAttribute('data-emag-seller') || nodes(card, '[data-emag-seller]').length > 0;
  return {
    seller: sellerName ?? (selfBadge ? 'eMAG' : null),
    isEmagSeller: sellerName ? /^emag$/i.test(sellerName) : hasSelfFlag || selfBadge ? selfBadge : null,
  };
}

function parseCard(card: Element, pageUrl: string, currency: EmagCurrency, pageBrands: ListingBrandDictionary): ListingProduct | null {
  const payload = readCardPayload(card);
  const titleNode = nodes(card, '.card-v2-title, .card-v2-title-wrapper a, .card-title, [itemprop="name"]')[0];
  const links = nodes(card, 'a[href*="/pd/"]');
  const url = [titleNode?.getAttribute('href'), card.getAttribute('data-product-url'), card.getAttribute('data-url'), ...links.map((link) => link.getAttribute('href'))]
    .map((href) => safeImageUrl(href, pageUrl))
    .find((href) => href?.startsWith('https://') && emagMarketFromUrl(href) === emagMarketFromUrl(pageUrl) && productIdFromUrl(href)) ?? null;
  const id = (url && productIdFromUrl(url)) ?? clean(card.getAttribute('data-pnk')) ?? payloadName(payload?.pnk)
    ?? clean(card.getAttribute('data-product-id') ?? card.getAttribute('data-id'));
  const title = clean(card.getAttribute('data-product-name') ?? card.getAttribute('data-title') ?? card.getAttribute('data-name'))
    ?? value(titleNode ?? links[0], 'title', 'content') ?? payloadName(payload?.product_name);
  if (!id && !url && !title) return null;
  const imageNode = (nodes(card, '.card-v2-thumb img, .card-v2-thumb-inner img, a[href*="/pd/"] img, img[itemprop="image"]')[0]
    ?? nodes(card, 'img[data-src], img[src], img[data-srcset]')[0]) as HTMLImageElement | undefined;
  const imageUrl = [card.getAttribute('data-image-url'), imageNode?.getAttribute('data-src'), imageNode?.getAttribute('data-original'),
    imageNode?.currentSrc, imageNode?.getAttribute('src'), imageNode?.getAttribute('data-srcset')?.trim().split(/\s+/, 1)[0]]
    .map((source) => safeImageUrl(source, pageUrl)).find(Boolean) ?? null;
  const brandNode = nodes(card, '[data-brand-name], [data-brand], .card-v2-brand, .product-brand, [itemprop="brand"]')[0];
  const brand = clean(card.getAttribute('data-brand-name') ?? card.getAttribute('data-brand'))
    ?? value(brandNode?.querySelector('[itemprop="name"]') ?? brandNode, 'data-brand-name', 'data-brand', 'content')
    ?? payloadName(payload?.brand_name) ?? payloadName(payload?.brand) ?? matchListingBrandCandidates(title, pageBrands);
  return {
    id, url, imageUrl, title, brand, ...readPrices(card, currency), ...readRating(card), ...readSeller(card, payload),
    isPromoted: hasBadge(card, ['data-promoted', 'data-sponsored', 'data-is-promoted', 'data-is-sponsored'], promotedSelector, promotedText)
      || !!clean(card.getAttribute('data-label-sef-name'))
      || nodes(card, '[data-label-sef-name]').some((node) => !!clean(node.getAttribute('data-label-sef-name')))
      || /(?:^|\s)(?:promovat|promoted|sponsored|advertisement|ad-card)(?:\s|$)/iu.test(card.className.toString())
      || /^(?:true|1)$/iu.test(String(payload?.is_promoted ?? payload?.is_sponsored ?? payload?.sponsored ?? '')),
    isGenius: hasBadge(card, ['data-genius', 'data-genius-eligible'], geniusSelector, /^genius$/i),
  };
}

export function parseListing(document: Document, pageUrl: string, dictionary?: ListingBrandDictionary | null): ListingProduct[] {
  const market = listingMarketFromUrl(pageUrl);
  if (!market) return [];
  // 保加利亚站无币种标识时按 EUR 展示，保留卡片明确标注的历史 BGN 价格。
  const currency = market === 'BG' ? 'EUR' : marketCurrencies[market];
  const grid = document.querySelector(resultGrid);
  const pageBrands = new Map<string, ListingBrand>([...readListingBrands(document, cardSelector)]
    .map(([key, name]) => [key, { name, count: null }]));
  for (const [key, brand] of dictionary ?? []) pageBrands.set(key, brand);
  const products = new Map<string | Element, ListingProduct>();
  for (const card of (grid ?? document).querySelectorAll(cardSelector)) {
    if (card.closest(hidden + ', ' + excluded) || card.parentElement?.closest(cardSelector)) continue;
    const product = parseCard(card, pageUrl, currency, pageBrands);
    if (!product) continue;
    // 同款自然结果和广告位分别计入，重复渲染的同款同类卡片只保留一行。
    const identity = product.id ? (product.isPromoted ? 'ad:' : 'organic:') + product.id.toUpperCase() : card;
    const previous = products.get(identity);
    if (previous && (previous.price !== null || product.price === null)) continue;
    products.set(identity, product);
  }
  return [...products.values()];
}
