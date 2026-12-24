import { listingBrandKey, type calculateListingKpis } from './listingData';
import type { ListingProduct } from './listingProduct';

const TOP_COUNT = 10;
export const HIGH_CONCENTRATION = 60;

export const competitionLevels = [
  { max: 30, tone: 'green', label: '竞争较弱', guidance: '' },
  { max: 60, tone: 'lime', label: '竞争适中', guidance: '优选切入区间' },
  { max: 80, tone: 'orange', label: '竞争较激烈', guidance: '需差异化或广告预算' },
  { max: 100, tone: 'red', label: '高度内卷红海', guidance: '头部或品牌垄断明显' },
] as const;

type MarketKpis = Pick<ReturnType<typeof calculateListingKpis>, 'promoted' | 'lowReviewShare'>;

export interface MonthlySalesSnapshot {
  reviewSnapshotR?: number;
  weightingSnapshotW?: number;
  estMonthlySales: number;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
export const sharePercent = (value: number, total: number) => total > 0 ? value / total * 100 : 0;

export function calculateListingMarket(
  products: readonly ListingProduct[], kpis: MarketKpis, snapshot30d?: MonthlySalesSnapshot,
) {
  const reviews = products.map(({ reviewCount }) => reviewCount ?? 0).sort((left, right) => right - left);
  const totalReviews = sum(reviews);
  const middle = Math.floor(reviews.length / 2);
  const medianReviewCount = reviews.length % 2 === 0
    ? ((reviews[middle - 1] ?? 0) + (reviews[middle] ?? 0)) / 2 : reviews[middle];

  const brandReviews = new Map<string, number>();
  let unknownBrandReviews = 0;
  for (const { brand, reviewCount } of products) {
    const key = listingBrandKey(brand);
    const reviews = reviewCount ?? 0;
    if (key === null) unknownBrandReviews += reviews;
    else brandReviews.set(key, (brandReviews.get(key) ?? 0) + reviews);
  }

  const topProductShare = sharePercent(sum(reviews.slice(0, TOP_COUNT)), totalReviews);
  const topBrandShare = sharePercent(sum([...brandReviews.values()].sort((left, right) => right - left).slice(0, TOP_COUNT)), totalReviews);
  const snapshotSales = snapshot30d?.estMonthlySales;
  const estMonthlySales = snapshotSales !== undefined && Number.isFinite(snapshotSales) && snapshotSales >= 0
    ? snapshotSales : totalReviews * 10;

  const dimensions = [
    { label: '老品评论门槛', weight: 30, score: 0.5 * (100 - (kpis.lowReviewShare ?? 0) * 100)
      + 0.5 * Math.min(100, medianReviewCount / 200 * 100) },
    { label: '头部垄断度', weight: 25, score: topProductShare },
    { label: '广告内卷度', weight: 20, score: sharePercent(kpis.promoted, products.length) },
    { label: '品牌壁垒度', weight: 15, score: topBrandShare },
    { label: '市场拥挤度', weight: 10, score: Math.min(100, Math.log10(estMonthlySales + 1) / 4 * 100) },
  ];
  const score = Math.round(dimensions.reduce((total, dimension) => total + dimension.score * dimension.weight / 100, 0));
  const level = competitionLevels.find(({ max }) => score <= max) ?? competitionLevels[3];
  const lowDemand = score <= competitionLevels[0].max && (totalReviews < 50 || estMonthlySales < 300);

  return { totalReviews, medianReviewCount, topProductShare, topBrandShare, concentrationSampleLow: totalReviews < 30,
    unknownBrandShare: sharePercent(unknownBrandReviews, totalReviews), estMonthlySales, dimensions, score, level, lowDemand };
}
