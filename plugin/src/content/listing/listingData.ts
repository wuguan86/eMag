import type { EmagCurrency } from '../../types';
import { normalizeReference } from '../../utils/productMetadata';
import type { ListingProduct } from './listingProduct';

export interface ListingFilters {
  excludePromoted: boolean;
  lowReviewsOnly: boolean;
  geniusOnly: boolean;
  keyword: string;
}

export type SortField = 'price' | 'rating' | 'reviewCount';
export interface ListingSort { field: SortField; direction: 'asc' | 'desc' }

const isLowReview = (product: ListingProduct) => product.reviewCount !== null && product.reviewCount < 10;
const average = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const ratio = (count: number, total: number) => total ? count / total : null;
const known = (value: number | null): value is number => value !== null;

export function listingBrandKey(brand: ListingProduct['brand']) {
  const key = normalizeReference(brand ?? '').replace(/['’‘`]/gu, '');
  return ['', '—', '未识别', 'oem', '疑似oem', '疑似 oem'].includes(key) ? null : key;
}

export function calculateListingKpis(products: readonly ListingProduct[]) {
  const prices = new Map<EmagCurrency, number[]>();
  const brandCounts = new Map<string, { name: string; count: number }>();
  for (const { price } of products) {
    if (!price) continue;
    const values = prices.get(price.currency) ?? [];
    values.push(price.amount);
    prices.set(price.currency, values);
  }
  for (const { brand } of products) {
    const key = listingBrandKey(brand);
    if (!brand || !key) continue;
    const current = brandCounts.get(key);
    brandCounts.set(key, { name: current?.name ?? brand, count: (current?.count ?? 0) + 1 });
  }
  const reviews = products.map(({ reviewCount }) => reviewCount).filter(known);
  const topBrand = [...brandCounts.values()].sort((left, right) => right.count - left.count)[0] ?? null;
  return {
    total: products.length,
    promoted: products.filter(({ isPromoted }) => isPromoted).length,
    prices: [...prices].map(([currency, values]) => ({
      currency, average: average(values)!, min: Math.min(...values), max: Math.max(...values),
    })),
    averageRating: average(products.map(({ rating }) => rating).filter(known)),
    averageReviewCount: average(reviews),
    lowReviewShare: ratio(products.filter(isLowReview).length, reviews.length),
    reviewCoverage: reviews.length,
    geniusShare: ratio(products.filter(({ isGenius }) => isGenius).length, products.length),
    topBrand: topBrand ? { ...topBrand, share: ratio(topBrand.count, products.length) } : null,
  };
}

export function filterAndSortListing(products: readonly ListingProduct[], filters: ListingFilters, sort: ListingSort | null) {
  const terms = normalizeReference(filters.keyword).split(' ').filter(Boolean);
  const filtered = products.filter((product) => {
    if ((filters.excludePromoted && product.isPromoted) || (filters.lowReviewsOnly && !isLowReview(product))
      || (filters.geniusOnly && !product.isGenius)) return false;
    if (!terms.length) return true;
    const searchText = normalizeReference([product.title, product.brand, product.seller, product.id].join(' '));
    return terms.every((term) => searchText.includes(term));
  });
  if (!sort) return filtered;
  return filtered.sort((left, right) => {
    const leftValue = sort.field === 'price' ? left.price?.amount ?? null : left[sort.field];
    const rightValue = sort.field === 'price' ? right.price?.amount ?? null : right[sort.field];
    // 缺失值始终置底，混合币种只在相同币种内比较金额。
    if (leftValue === null) return rightValue === null ? 0 : 1;
    if (rightValue === null) return -1;
    if (sort.field === 'price' && left.price && right.price && left.price.currency !== right.price.currency) {
      return left.price.currency.localeCompare(right.price.currency);
    }
    return (leftValue - rightValue) * (sort.direction === 'asc' ? 1 : -1);
  });
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  // 防止来自商品页面的文本在 Excel 中被作为公式执行。
  const literal = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@])/u.test(text) ? "'" + text : text;
  return /[,"\r\n]/.test(literal) ? '"' + literal.replaceAll('"', '""') + '"' : literal;
}

export function formatListingCsv(products: readonly ListingProduct[]): string {
  const headers = ['商品 ID', '标题', '商品 URL', '主图 URL', '品牌', '售价', '售价币种', '原价', '原价币种', '折扣率', '评分', '评论数',
    '广告位 (Promovat)', 'Genius'];
  const rows = products.map((product) => [
    product.id, product.title, product.url, product.imageUrl, product.brand, product.price?.amount ?? null, product.price?.currency ?? null,
    product.originalPrice?.amount ?? null, product.originalPrice?.currency ?? null,
    product.discount === null ? null : product.discount + '%', product.rating, product.reviewCount,
    product.isPromoted ? '是' : '否', product.isGenius ? '是' : '否',
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
