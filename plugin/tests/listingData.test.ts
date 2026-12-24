import { describe, expect, it } from 'vitest';
import { calculateListingKpis, filterAndSortListing, formatListingCsv, type ListingFilters } from '../src/content/listing/listingData';
import type { ListingProduct } from '../src/content/listing/listingProduct';
import { calculateListingMarket } from '../src/content/listing/listingMarket';
import { calculateListingPriceBands } from '../src/content/listing/listingPriceBands';

const item = (details: Partial<ListingProduct>): ListingProduct => ({
  id: null, title: null, url: null, imageUrl: null, brand: null, price: null, originalPrice: null, discount: null,
  rating: null, reviewCount: null, isPromoted: false, isGenius: false, seller: null, isEmagSeller: null, ...details,
});
const products = [
  item({ id: 'A', title: 'Căști wireless', brand: 'Márka', price: { amount: 150, currency: 'RON' }, rating: 4.2, reviewCount: 0, isGenius: true, isEmagSeller: true, seller: 'eMAG' }),
  item({ id: 'B', title: 'Căști Bluetooth', price: { amount: 50, currency: 'RON' }, rating: 4.8, reviewCount: 9, isPromoted: true, isGenius: true, isEmagSeller: false }),
  item({ id: 'C', title: 'Kávéfőző', price: { amount: 20, currency: 'EUR' }, reviewCount: 10 }),
  item({ id: 'D', title: 'Слушалки' }),
];
const filters: ListingFilters = { keyword: '', excludePromoted: false, lowReviewsOnly: false, geniusOnly: false };
const ids = (items: readonly ListingProduct[]) => items.map(({ id }) => id);

describe('市场概览', () => {
  it('按币种计算价格，并按已识别样本计算评论与自营口径', () => {
    const result = calculateListingKpis(products);
    expect(result).toEqual({
      total: 4, promoted: 1, prices: [
        { currency: 'RON', average: 100, min: 50, max: 150 },
        { currency: 'EUR', average: 20, min: 20, max: 20 },
      ],
      averageRating: 4.5, averageReviewCount: 19 / 3, lowReviewShare: 2 / 3, reviewCoverage: 3,
      geniusShare: 0.5, topBrand: { name: 'Márka', count: 1, share: 0.25 },
    });
  });

  it('空列表和缺失样本不生成虚假的均值或比例', () => {
    expect(calculateListingKpis([])).toMatchObject({ total: 0, promoted: 0, prices: [], averageRating: null,
      lowReviewShare: null, geniusShare: null, topBrand: null });
    expect(calculateListingKpis([products[3]])).toMatchObject({ reviewCoverage: 0, averageReviewCount: null,
      lowReviewShare: null, geniusShare: 0, topBrand: null });
  });

  it('按品牌归一名去重，Top 1 占比以当前页商品总数计算', () => {
    const result = calculateListingKpis([
      item({ brand: 'DeLonghi' }), item({ brand: 'De’Longhi' }), item({ brand: 'Philips' }), item({ brand: null }),
    ]);
    expect(result.topBrand).toEqual({ name: 'DeLonghi', count: 2, share: 0.5 });
  });
});

describe('当前页市场分析', () => {
  it('评论数缺失按零处理，并计算商品集中度、品牌集中度和竞争指数', () => {
    const products = [
      item({ brand: 'Brand A', reviewCount: 100, isPromoted: true }),
      item({ brand: 'Brand A', reviewCount: 50 }),
      item({ brand: '疑似OEM', reviewCount: 20 }),
      item({ brand: 'Brand B', reviewCount: null }),
    ];
    const result = calculateListingMarket(products, {
      promoted: 1, lowReviewShare: 0.25,
    });
    expect(result.totalReviews).toBe(170);
    expect(result.medianReviewCount).toBe(35);
    expect(result.topProductShare).toBe(100);
    expect(result.topBrandShare).toBeCloseTo(150 / 170 * 100);
    expect(result.unknownBrandShare).toBeCloseTo(20 / 170 * 100);
    expect(result.estMonthlySales).toBe(1700);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('零评论仍显示零占比和零估算销量，并为低需求蓝海附加提示', () => {
    const result = calculateListingMarket([item({ brand: 'OEM', reviewCount: null })], {
      promoted: 0, lowReviewShare: 1,
    });
    expect(result).toMatchObject({ totalReviews: 0, topProductShare: 0, topBrandShare: 0,
      unknownBrandShare: 0, estMonthlySales: 0, lowDemand: true, score: 0 });
  });

  it('按币种和商品数分位划分价格带并统计机会带权重', () => {
    const bands = calculateListingPriceBands([
      item({ price: { amount: 10, currency: 'RON' }, reviewCount: 80 }),
      item({ price: { amount: 20, currency: 'RON' }, reviewCount: 0 }),
      item({ price: { amount: 30, currency: 'RON' }, reviewCount: null }),
      item({ price: { amount: 40, currency: 'EUR' }, reviewCount: 50 }),
      item({ price: null, reviewCount: 10 }),
    ], 140);
    expect(bands).toHaveLength(4);
    expect(bands.filter(({ currency }) => currency === 'RON')).toHaveLength(3);
    expect(bands.every(({ productShare, reviewShare }) => productShare >= 0 && reviewShare >= 0)).toBe(true);
    expect(bands.every(({ opportunity }) => typeof opportunity === 'boolean')).toBe(true);
  });
});

describe('排序和筛选', () => {
  it('组合筛选广告位、低评论、Genius 和不区分重音的关键词', () => {
    expect(ids(filterAndSortListing(products, { ...filters, lowReviewsOnly: true }, null))).toEqual(['A', 'B']);
    expect(ids(filterAndSortListing(products, { ...filters, geniusOnly: true }, null))).toEqual(['A', 'B']);
    expect(ids(filterAndSortListing(products, { keyword: 'CASTI marka', excludePromoted: true, lowReviewsOnly: true, geniusOnly: true }, null)))
      .toEqual(['A']);
    expect(ids(filterAndSortListing(products, { ...filters, keyword: 'слушалки' }, null))).toEqual(['D']);
  });

  it('价格、评分、评论数双向排序，缺失值置底且保持原始数据顺序', () => {
    expect(ids(filterAndSortListing(products, filters, { field: 'price', direction: 'asc' }))).toEqual(['C', 'B', 'A', 'D']);
    expect(ids(filterAndSortListing(products, filters, { field: 'price', direction: 'desc' }))).toEqual(['C', 'A', 'B', 'D']);
    expect(ids(filterAndSortListing(products, filters, { field: 'rating', direction: 'asc' }))).toEqual(['A', 'B', 'C', 'D']);
    expect(ids(filterAndSortListing(products, filters, { field: 'rating', direction: 'desc' }))).toEqual(['B', 'A', 'C', 'D']);
    expect(ids(filterAndSortListing(products, filters, { field: 'reviewCount', direction: 'asc' }))).toEqual(['A', 'B', 'C', 'D']);
    expect(ids(filterAndSortListing(products, filters, { field: 'reviewCount', direction: 'desc' }))).toEqual(['C', 'B', 'A', 'D']);
    expect(ids(products)).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('CSV 导出', () => {
  it('保留 UTF-8 BOM、中文表头、多语言文本、逗号、引号及换行', () => {
    const csv = formatListingCsv([
      item({ id: 'A', title: 'Căști, "Audio"\nСлушалки Őrölt', brand: '=公式', url: 'https://emag.ro/x/pd/A/',
        price: { amount: 1234.56, currency: 'RON' }, reviewCount: 0, isGenius: true, seller: 'eMAG', isEmagSeller: true }),
    ]);
    expect([...new TextEncoder().encode(csv).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toMatch(/^\uFEFF商品 ID,标题,商品 URL,主图 URL,品牌,售价/);
    expect(csv).toContain('\r\nA,"Căști, ""Audio""\nСлушалки Őrölt",https://emag.ro/x/pd/A/,,\'=公式,1234.56,RON,,,,,0,否,是\r\n');
    expect(csv.split('\r\n')[0]).not.toContain('卖家');
    expect(csv.split('\r\n')[0]).not.toContain('eMAG 自营');
    expect(csv.split('\r\n')[1]).not.toContain('eMAG');
  });

  it('只输出传入的筛选结果及对应的排序顺序', () => {
    const visible = filterAndSortListing(products, { ...filters, lowReviewsOnly: true }, { field: 'reviewCount', direction: 'desc' });
    expect(formatListingCsv(visible).trimEnd().split('\r\n').slice(1).map((line) => line[0])).toEqual(['B', 'A']);
  });
});
