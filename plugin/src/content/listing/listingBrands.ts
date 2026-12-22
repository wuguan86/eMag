import { normalizeReference } from '../../utils/productMetadata';

const brandHeading = /^(?:brand|marcă|marca|производител|марка|márka)$/iu;
const brandHeadingSelector = 'h2, h3, h4, h5, h6, legend, summary, button, a, strong, span, div';
const filterOptions = 'label:is([for], :has(input[type="checkbox"])), [role="checkbox"], a:has([class*="checkbox" i])';
const normalizeBrand = (value: string) => normalizeReference(value).replace(/['’‘]/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function directText(element: Element) {
  return [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join('').trim();
}

export function isListingBrandFilterNode(document: Document, node: Node, cardSelector: string) {
  return hasListingBrandFilterMutation(document, [node], cardSelector);
}

export function hasListingBrandFilterMutation(document: Document, nodes: readonly Node[], cardSelector: string) {
  const elements = nodes.map((node) => node instanceof Element ? node : node.parentElement).filter((node): node is Element => !!node);
  if (!elements.length) return false;
  if (elements.some((element) => element.closest('[class*="brand-filter" i], [id*="brand-filter" i], [data-filter="brand" i], [data-filter-name="brand" i]'))) {
    return true;
  }
  return [...document.querySelectorAll(brandHeadingSelector)].some((heading) => {
    if (!brandHeading.test(directText(heading)) || heading.closest(cardSelector)) return false;
    for (let group = heading.parentElement; group && group !== document.body; group = group.parentElement) {
      if (group.querySelector(cardSelector)) break;
      if (group.querySelector(filterOptions) && elements.some((element) => group.contains(element))) return true;
    }
    return false;
  });
}

export function readListingBrands(document: Document, cardSelector: string) {
  const options = new Set<Element>(document.querySelectorAll('[data-filter="brand" i] label, [data-filter-name="brand" i] label, label:has(input[name="brand" i])'));
  for (const heading of document.querySelectorAll(brandHeadingSelector)) {
    if (!brandHeading.test(directText(heading)) || heading.closest(cardSelector)) continue;
    for (let group = heading.parentElement; group && group !== document.body; group = group.parentElement) {
      // 只从品牌标题所在筛选组取选项，避免把整个搜索页的其他筛选项算作品牌。
      if (group.querySelector(cardSelector)) break;
      const labels = group.querySelectorAll(filterOptions);
      if (!labels.length) continue;
      for (const label of labels) options.add(label);
      break;
    }
  }
  const brands = new Map<string, string>();
  for (const option of options) {
    const name = (option.getAttribute('data-brand-name') ?? option.textContent ?? '')
      .replace(/\s*\([\d.,\s]+\)\s*$/u, '').replace(/\s+/g, ' ').trim();
    const normalized = normalizeBrand(name);
    if (normalized.length >= 2 && !brands.has(normalized)) brands.set(normalized, name);
  }
  return brands;
}

export function matchListingBrand(title: string | null, brands: ReadonlyMap<string, string>) {
  if (!title || !brands.size) return null;
  const normalizedTitle = ' ' + normalizeBrand(title) + ' ';
  let best: { name: string; position: number; length: number } | null = null;
  for (const [normalized, name] of brands) {
    const position = normalizedTitle.indexOf(' ' + normalized + ' ');
    if (position >= 0 && (!best || position < best.position || (position === best.position && normalized.length > best.length))) {
      best = { name, position, length: normalized.length };
    }
  }
  return best?.name ?? null;
}
