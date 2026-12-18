import type { ProductMetadataField } from '../types';
import { findProductNodes, isCurrentProductNode, productSelectors } from './selectors';

export const normalizeReference = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || null;
const genericBrandLink = /^(?:vezi toate produsele|vezi produse|toate produsele|brand|marca)$/i;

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
  const evidence: Record<Exclude<ProductMetadataField, 'lowestOtherOfferRon'>, Node[]> = { brandName: [], breadcrumbs: [] };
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
  return { brandName, breadcrumbs, evidence };
}
