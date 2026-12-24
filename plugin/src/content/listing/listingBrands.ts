import { normalizeReference } from '../../utils/productMetadata';

const brandHeading = /^(?:brand|marcă|marca|производител|марка|márka)$/iu;
const brandHeadingSelector = 'h2, h3, h4, h5, h6, legend, summary, button, a, strong, span, div';
const filterOptions = 'label:is([for], :has(input[type="checkbox"])), [role="checkbox"], a:has([class*="checkbox" i])';
const normalizeBrand = (value: string) => normalizeReference(value).replace(/['’‘]/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface ListingBrand { name: string; count: number | null }
export type ListingBrandDictionary = ReadonlyMap<string, ListingBrand>;
const brandCache = new Map<string, ListingBrandDictionary>();
const pendingBrandRequests = new Map<string, Promise<ListingBrandDictionary | null>>();

function extractJsonArray(source: string, start: number) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index++) {
    const character = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '[') depth++;
    else if (character === ']' && --depth === 0) return source.slice(start, index + 1);
  }
  return null;
}

function readBrandFilterId(document: Document) {
  for (const script of document.scripts) {
    const source = script.textContent ?? '';
    const match = /"filters"\s*:\s*\[/u.exec(source);
    if (!match || match.index === undefined) continue;
    const start = source.indexOf('[', match.index);
    const array = extractJsonArray(source, start);
    if (!array) continue;
    try {
      const filters: unknown = JSON.parse(array);
      if (!Array.isArray(filters)) continue;
      const brand = filters.find((filter) => {
        if (!filter || typeof filter !== 'object') return false;
        const record = filter as Record<string, unknown>;
        const type = record.type && typeof record.type === 'object' ? record.type as Record<string, unknown> : null;
        return normalizeReference(String(type?.name ?? record.name ?? '')) === 'brand';
      });
      if (brand && typeof brand === 'object' && 'id' in brand && String(brand.id)) return String(brand.id);
    } catch { /* 页面脚本可能是非 JSON 格式，继续尝试其他脚本 */ }
  }
  return '6415';
}

function searchQuery(url: URL) {
  const pathQuery = /^\/search\/([^/]+)/iu.exec(url.pathname)?.[1];
  const query = pathQuery ?? url.searchParams.get('query') ?? url.searchParams.get('q');
  if (!query) return '';
  try { return decodeURIComponent(query).trim(); } catch { return query.trim(); }
}

function readCachedBrands(key: string): ListingBrandDictionary | null {
  const memory = brandCache.get(key);
  if (memory) return memory;
  try {
    const saved = sessionStorage.getItem('emag-listing-brands:' + key);
    if (!saved) return null;
    const entries = JSON.parse(saved) as [string, ListingBrand][];
    const brands = new Map(entries);
    brandCache.set(key, brands);
    return brands;
  } catch { return null; }
}

export async function loadListingBrands(document: Document, pageUrl: string): Promise<ListingBrandDictionary | null> {
  let url: URL;
  try { url = new URL(pageUrl); } catch { return null; }
  if (!/^\/search(?:\/|$)/iu.test(url.pathname)) return null;
  const query = searchQuery(url);
  if (!query) return null;
  const key = url.hostname + ':' + normalizeReference(query);
  const cached = readCachedBrands(key);
  if (cached) return cached;
  const pending = pendingBrandRequests.get(key);
  if (pending) return pending;
  const request = (async () => {
    try {
      const filterId = readBrandFilterId(document);
      const endpoint = new URL('/get-filter-values-for-search-by-filters', url.origin);
      endpoint.search = new URLSearchParams({
        source_id: '7', 'filters[hasFiltersSelected]': 'false', 'filters[shop_id]': '1',
        'filters[page_type]': 'search', 'filters[query]': query, filter_id: filterId,
      }).toString();
      const response = await fetch(endpoint, { credentials: 'include' });
      if (!response.ok) return null;
      const json: unknown = await response.json();
      if (!json || typeof json !== 'object' || !('data' in json)) return null;
      const data = json.data;
      if (!data || typeof data !== 'object' || !('filters' in data)) return null;
      const availableFilters = data.filters && typeof data.filters === 'object' && 'items' in data.filters
        ? data.filters.items : data.filters;
      if (!Array.isArray(availableFilters)) return null;
      const filter = availableFilters.find((entry) => entry && typeof entry === 'object'
        && 'items' in entry && ('id' in entry && String(entry.id) === filterId
          || 'type' in entry && entry.type && typeof entry.type === 'object' && 'name' in entry.type
          && normalizeReference(String(entry.type.name)) === 'brand'));
      if (!filter || typeof filter !== 'object' || !('items' in filter) || !Array.isArray(filter.items)) return null;
      const brands = new Map<string, ListingBrand>();
      for (const item of filter.items) {
        if (!item || typeof item !== 'object' || !('name' in item)) continue;
        const name = String(item.name).trim();
        if (!name || name.length < 2 || name.toUpperCase() === 'OEM' || ('id' in item && String(item.id) === '35')) continue;
        const normalized = normalizeBrand(name);
        if (!normalized || brands.has(normalized)) continue;
        brands.set(normalized, { name, count: 'count' in item && Number.isFinite(Number(item.count)) ? Number(item.count) : null });
      }
      if (!brands.size) return null;
      brandCache.set(key, brands);
      try { sessionStorage.setItem('emag-listing-brands:' + key, JSON.stringify([...brands])); } catch { /* 存储不可用时保留内存缓存 */ }
      return brands;
    } catch (error) {
      console.warn('读取 eMAG 品牌筛选词典失败', error);
      return null;
    } finally { pendingBrandRequests.delete(key); }
  })();
  pendingBrandRequests.set(key, request);
  return request;
}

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
  return matchListingBrandCandidates(title, new Map([...brands].map(([key, name]) => [key, { name, count: null }])));
}

export function matchListingBrandCandidates(title: string | null, brands: ListingBrandDictionary) {
  if (!title || !brands.size) return null;
  const normalizedTitle = normalizeBrand(title);
  const compatibilityPhrase = /\bcompatibil(?:a|e)?(?:\s+cu)?\b/iu;
  const compatibilityPosition = compatibilityPhrase.exec(normalizedTitle)?.index;
  const titleForMatching = compatibilityPosition === undefined
    ? normalizedTitle : normalizedTitle.slice(0, compatibilityPosition).trim();
  const suitabilityPhrase = /\b(?:pentru|dedicat(?:a|e)?)\b/iu;
  const suitabilityPosition = suitabilityPhrase.exec(titleForMatching)?.index;
  const hits = [...brands].flatMap(([normalized, brand]) => {
    const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const position = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').exec(titleForMatching)?.index;
    return position === undefined ? [] : [{ normalized, position, ...brand }];
  });
  const specificHits = hits.filter((candidate) => !hits.some((other) => other.normalized !== candidate.normalized
    && other.normalized.includes(candidate.normalized)));
  specificHits.sort((left, right) => {
    const leftBeforeSuitability = suitabilityPosition === undefined || left.position < suitabilityPosition;
    const rightBeforeSuitability = suitabilityPosition === undefined || right.position < suitabilityPosition;
    return Number(rightBeforeSuitability) - Number(leftBeforeSuitability)
      || (right.count ?? -1) - (left.count ?? -1)
      || right.normalized.length - left.normalized.length;
  });
  return specificHits[0]?.name ?? null;
}
