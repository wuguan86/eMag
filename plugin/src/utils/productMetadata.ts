import type { ProductMetadataField } from '../types';
import { findProductNodes, isCurrentProductNode, productSelectors } from './selectors';
import { findStructuredProduct, productIdFromUrl } from './structuredProduct';

export const normalizeReference = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || null;
const genericBrandLink = /^(?:vezi toate produsele|vezi produse|toate produsele|brand|marca)$/i;
const categoryIdKeys = new Set(['categoryid', 'categoryleafid', 'leafcategoryid']);

function numericCategoryId(value: unknown): number | null {
  const candidate = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : null;
  return candidate !== null && Number.isSafeInteger(candidate) && candidate > 0 ? candidate : null;
}

function categoryIdInValue(value: unknown, depth = 0): number | null {
  if (depth > 10 || value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const match = categoryIdInValue(item, depth + 1);
      if (match !== null) return match;
    }
    return null;
  }
  for (const [key, nested] of Object.entries(value)) {
    if (categoryIdKeys.has(key.replace(/[^a-z\d]/gi, '').toLowerCase())) {
      const match = numericCategoryId(nested);
      if (match !== null) return match;
    }
    if (key.replace(/[^a-z\d]/gi, '').toLowerCase() === 'category' && nested !== null && typeof nested === 'object') {
      const category = nested as Record<string, unknown>;
      const match = numericCategoryId(category.leafId ?? category.categoryLeafId ?? category.id);
      if (match !== null) return match;
    }
  }
  for (const nested of Object.values(value)) {
    const match = categoryIdInValue(nested, depth + 1);
    if (match !== null) return match;
  }
  return null;
}

function categoryIdFromScriptText(text: string): number | null {
  const property = /(?:["']?)(?:categoryLeafId|leafCategoryId|categoryId|category_id|category_leaf_id)(?:["']?)\s*[:=]\s*["']?(\d+)["']?/i.exec(text);
  return property ? numericCategoryId(property[1]) : null;
}

function readCategoryLeafId(document: Document, url: string): number | null {
  const dataAttributeNodes = findProductNodes(document, ['[data-category-leaf-id]', '[data-leaf-category-id]', '[data-category-id]'], url);
  for (const node of dataAttributeNodes) {
    const value = node.getAttribute('data-category-leaf-id') ?? node.getAttribute('data-leaf-category-id') ?? node.getAttribute('data-category-id');
    const categoryId = numericCategoryId(value);
    if (categoryId !== null) return categoryId;
  }
  const structured = findStructuredProduct(document, url);
  const structuredId = categoryIdInValue(structured);
  if (structuredId !== null) return structuredId;
  const pageProductId = productIdFromUrl(url)?.toLowerCase();
  for (const script of document.querySelectorAll('script')) {
    const content = script.textContent ?? '';
    const isDataLayer = /datalayer/i.test(content);
    const isCurrentProductJson = /application\/json/i.test(script.type) && pageProductId !== undefined && content.toLowerCase().includes(pageProductId);
    if (!content || (!isDataLayer && !isCurrentProductJson)) continue;
    if (isCurrentProductJson) {
      try {
        const parsedId = categoryIdInValue(JSON.parse(content) as unknown);
        if (parsedId !== null) return parsedId;
      } catch {
        // 部分 eMAG 页面会在 JSON 脚本外围写入注释，后续仍尝试读取 dataLayer 赋值。
      }
    }
    const categoryId = categoryIdFromScriptText(content);
    if (categoryId !== null) return categoryId;
  }
  const pageWindow = document.defaultView as (Window & { dataLayer?: unknown }) | null;
  return categoryIdInValue(pageWindow?.dataLayer);
}

function brandSource(node: Element): { node: Element; value: string } | null {
  let candidates: Element[];
  if (node.matches('tr')) {
    const cells = [...node.querySelectorAll('th,td')];
    if (!/^(?:brand|marca)$/.test(normalizeReference(cells[0]?.textContent ?? ''))) return null;
    candidates = cells[1] ? [cells[1]] : [];
  } else {
    candidates = [
      ...(node.hasAttribute('data-brand-name') && clean(node.getAttribute('data-brand-name')) ? [node] : []),
      ...node.querySelectorAll('[itemprop="name"]'), ...node.querySelectorAll('img[alt]'), node,
    ];
  }
  for (const source of candidates) {
    if (!isCurrentProductNode(source)) continue;
    const value = clean(source.getAttribute('data-brand-name')) ?? clean(source.getAttribute('content'))
      ?? clean(source.getAttribute('alt')) ?? clean(source.textContent);
    if (value && !genericBrandLink.test(value)) return { node: source, value };
  }
  return null;
}

export function readProductMetadata(document: Document, url: string) {
  const evidence: Record<Exclude<ProductMetadataField, 'lowestOtherOfferRon'>, Node[]> = { brandName: [], breadcrumbs: [], categoryLeafId: [] };
  let brandName: string | null = null;
  for (const candidate of findProductNodes(document, productSelectors.brand, url)) {
    const source = brandSource(candidate);
    if (!source) continue;
    brandName = source.value; evidence.brandName = [source.node]; break;
  }
  let breadcrumbs: string[] | null = null;
  for (const root of findProductNodes(document, productSelectors.breadcrumbs, url)) {
    const items = [...root.querySelectorAll('li, [itemprop="itemListElement"]')].filter((item) =>
      !item.matches('.btn-product-page-back-to-category') && !item.querySelector('a[href*="back-breadcrumb"]'));
    const names = items.map((item) => item.querySelector('[itemprop="name"]') ?? item);
    const valid = names.map((node) => ({ node, value: clean(node.getAttribute('content') ?? node.textContent) }))
      .filter((item): item is { node: Element; value: string } => !!item.value && !/^(?:inapoi|back|home|acasa)$/.test(normalizeReference(item.value)));
    if (valid.length) { breadcrumbs = [...new Set(valid.map((item) => item.value))]; evidence.breadcrumbs = valid.map((item) => item.node); break; }
  }
  const categoryLeafId = readCategoryLeafId(document, url);
  return { brandName, breadcrumbs, categoryLeafId, evidence };
}
