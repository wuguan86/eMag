import type { ProfitSettings } from '../types';
import type { EmagProductRating } from '../types';
import { findProductNodes, isCurrentProductNode } from './selectors';

const reviewSection = '#reviews-section, #reviews, [data-reviews], .reviews-section, .reviews-container, .js-reviews-container, [data-test="product-reviews"]';
const reviewRows = '.product-review-item, .js-review-item, [data-review-id], .review-item, [itemprop="review"], [data-test="review-item"]';
const reviewDates = '[itemprop="datePublished"], time, [data-review-date], .review-date, .product-review-date, .review-published, .product-review-user-meta > p';
const reviewCountNodes = '[data-review-count], [itemprop="reviewCount"], [data-test="review-count"], .reviews-count, .review-count, .page-section-title small, h2';
const reviewPending = '.js-reviews-loading, .reviews-loading, [data-reviews-loading], [aria-busy="true"], [data-load-more-reviews], .js-load-more-reviews, .load-more-reviews';
const pageLinks = '.reviews-paginator a, .reviews-paginator button, .pagination a, .pagination button, [data-review-page], [rel="next"]';
const noReviews = /nu (?:exist[aă]|sunt) (?:[îi]nc[aă] )?(?:recenzii|review-uri)|fii primul care scrie|няма (?:отзиви|ревюта)|все още няма (?:отзиви|ревюта)|még nincs (?:értékelés|vélemény)|nincsenek (?:értékelések|vélemények)|no reviews yet/iu;
const reviewCount = /(\d(?:[\d.\u00a0\u202f ]*\d)?)\s*(?:de\s+)?(?:review(?:-uri|s)?|recenzi(?:e|i)|отзив[аи]?|ревюта?|оценки?|értékelés|vélemény)/iu;
const dayMs = 86_400_000;

const monthNames = [
  /^(?:ian|jan|januar|яну)\w*|^яну/u, /^(?:feb|фев)/u, /^(?:mar|mart|мар)/u, /^(?:apr|апр)/u,
  /^(?:mai|maj|may|май)/u, /^(?:iun|jun|юни?)/u, /^(?:iul|jul|юли?)/u, /^(?:aug|авг)/u,
  /^(?:sep|szept|сеп)/u, /^(?:oct|okt|окт)/u, /^(?:noi|nov|ное)/u, /^(?:dec|дек)/u,
];
const marketTimeZones = { RO: 'Europe/Bucharest', BG: 'Europe/Sofia', HU: 'Europe/Budapest' };

export function readProductRating(document: Document, structured: unknown = null) {
  const root = [...document.querySelectorAll('.feedback-rating-2, [itemprop="aggregateRating"], [itemtype$="/AggregateRating"]')]
    .find((node) => isCurrentProductNode(node));
  const ratingNode = root?.querySelector('.rating-text, [itemprop="ratingValue"]');
  const ratingText = ratingNode?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const scoreText = ratingNode?.getAttribute('content') ?? /^(\d+(?:[.,]\d+)?)/.exec(ratingText)?.[1] ?? '';
  const score = /^\d+(?:[.,]\d+)?$/.test(scoreText) ? Number(scoreText.replace(',', '.')) : null;
  const countNode = root?.querySelector('[itemprop="reviewCount"], [data-review-count]')
    ?? root?.querySelector('.rating-text span, .reviews-count, .review-count');
  const countText = countNode?.getAttribute('content') ?? countNode?.getAttribute('data-review-count')
    ?? countNode?.textContent ?? ratingText;
  const countMatch = /(\d[\d.\u00a0\u202f ]*)\s*(?:review(?:-uri|s)?|recenzi(?:e|i)|отзив[аи]?|ревюта?|értékelés|vélemény)/iu.exec(countText);
  const count = countMatch?.[1].replace(/[.\s]/g, '');
  const recommendationNode = root?.querySelector('.positive-reviews strong, [data-recommendation-percent]');
  const recommendationText = recommendationNode?.getAttribute('data-recommendation-percent')
    ?? recommendationNode?.textContent?.trim() ?? '';
  const recommendation = /^(\d{1,3})\s*%?$/.exec(recommendationText)?.[1];
  const domValue: EmagProductRating = {
    score: score !== null && score >= 0 && score <= 5 ? score : null,
    reviewCount: count && /^\d+$/.test(count) && Number.isSafeInteger(Number(count)) ? Number(count) : null,
    recommendationPercent: recommendation && Number(recommendation) <= 100 ? Number(recommendation) : null,
  };
  if (Object.values(domValue).some((value) => value !== null)) return { value: domValue, nodes: root ? [root, ...root.querySelectorAll('.rating-text, .positive-reviews strong, [itemprop="reviewCount"]')] : [] };
  if (!structured || typeof structured !== 'object' || !('aggregateRating' in structured)) return { value: null, nodes: [] };
  const aggregate = structured.aggregateRating;
  if (!aggregate || typeof aggregate !== 'object') return { value: null, nodes: [] };
  const value = aggregate as Record<string, unknown>;
  const structuredScore = Number(value.ratingValue);
  const structuredCount = Number(value.reviewCount);
  return {
    value: {
      score: Number.isFinite(structuredScore) && structuredScore >= 0 && structuredScore <= 5 ? structuredScore : null,
      reviewCount: Number.isSafeInteger(structuredCount) && structuredCount >= 0 ? structuredCount : null,
      recommendationPercent: null,
    },
    nodes: [],
  };
}

function calendarDay(year: number, month: number, day: number): number | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime() : null;
}

export function parseReviewDate(text: string): number | null {
  const date = text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+г\.?$/, '');
  const numeric = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})\.?$/.exec(date);
  if (numeric) {
    const [, first, second, third] = numeric;
    return first.length === 4
      ? calendarDay(Number(first), Number(second), Number(third))
      : third.length === 4 ? calendarDay(Number(third), Number(second), Number(first)) : null;
  }
  const parts = date.split(/[.\s]+/).filter(Boolean);
  const yearFirst = parts.length === 3 && /^\d{4}$/.test(parts[0]);
  const year = Number(yearFirst ? parts[0] : parts[2]);
  const day = Number(yearFirst ? parts[2] : parts[0]);
  const monthText = yearFirst ? parts[1] : parts[1];
  const month = monthNames.findIndex((pattern) => pattern.test(monthText)) + 1;
  return month && Number.isInteger(day) && /^\d{4}$/.test(String(year))
    ? calendarDay(year, month, day) : null;
}

function reviewDate(row: Element, isVisible: (node: Element) => boolean) {
  const candidates = [row, ...row.querySelectorAll(reviewDates)];
  for (const node of candidates.filter(isVisible)) {
    const values = [node.getAttribute('datetime'), node.getAttribute('data-review-date'), node.getAttribute('content'),
      node !== row ? node.textContent : null];
    for (const value of values) {
      const day = value && parseReviewDate(value);
      if (typeof day === 'number') return { day, node };
    }
  }
  return null;
}

function declaredCount(root: Element): number | null {
  const nodes = [root, ...root.querySelectorAll(reviewCountNodes)];
  for (const node of nodes) {
    if (!isCurrentProductNode(node)) continue;
    const label = node.textContent?.trim() ?? '';
    const value = node.getAttribute('data-review-count') ?? node.getAttribute('content')
      ?? (node.matches(reviewCountNodes) && /^\d+$/.test(label) ? label : null) ?? reviewCount.exec(label)?.[1];
    const normalized = value?.replace(/[.\s]/g, '');
    if (normalized && /^\d+$/.test(normalized) && Number.isSafeInteger(Number(normalized))) return Number(normalized);
  }
  return null;
}

export function readReviewActivity(document: Document, url: string, market: ProfitSettings['market'], now: number) {
  const visibility = new Map<Element, boolean>();
  const isVisible = (node: Element): boolean => {
    const cached = visibility.get(node);
    if (cached !== undefined) return cached;
    const style = document.defaultView?.getComputedStyle(node);
    // 折叠节点已在 DOM 内时也不能计入；保留语义日期节点的 content 属性。
    const visible = isCurrentProductNode(node) && !node.matches('.collapse:not(.show, .in), .collapsing, details:not([open])')
      && (node.matches('meta') || (style?.display !== 'none' && style?.visibility !== 'hidden' && !node.matches('.d-none:not([class*="d-md-"], [class*="d-lg-"])')))
      && (!node.parentElement || isVisible(node.parentElement));
    visibility.set(node, visible);
    return visible;
  };
  const roots = findProductNodes(document, [reviewSection], url);
  const matches = [...document.querySelectorAll(reviewRows)].filter((row) => row.closest(reviewSection)
    && !row.parentElement?.closest(reviewRows));
  const counts = roots.map(declaredCount).filter((value): value is number => value !== null);
  const total = counts.length ? Math.max(...counts) : null;
  const visibleRows = matches.filter(isVisible);
  const dates = new Map<string | Element, { day: number; node: Element } | null>();
  for (const row of visibleRows) {
    const link = row.querySelector('a[href*="/review/"]')?.getAttribute('href');
    const identity = row.getAttribute('data-review-id') || row.getAttribute('data-id') || link?.match(/\/review\/([^/?#]+)/)?.[1] || row;
    const date = reviewDate(row, isVisible);
    if (!dates.get(identity)) dates.set(identity, date);
  }
  const foundDates = [...dates.values()].filter((date) => date !== null);
  const todayParts = new Intl.DateTimeFormat('en-CA', { timeZone: marketTimeZones[market], year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(now));
  const part = (key: string) => Number(todayParts.find((entry) => entry.type === key)?.value);
  const today = calendarDay(part('year'), part('month'), part('day')) ?? now;
  const validDates = foundDates.filter(({ day }) => day <= today);
  const latest = validDates.reduce((newest, { day }) => Math.max(newest, day), -Infinity);
  const empty = !dates.size && (total === 0 || roots.some((root) => isVisible(root) && noReviews.test(root.textContent ?? '')));
  const extraPages = roots.some((root) => [...root.querySelectorAll(pageLinks)]
    .some((node) => isVisible(node) && !node.closest('[disabled], [aria-disabled="true"], .disabled, .active, [aria-current="page"]')));
  const loading = roots.some((root) => root.matches(reviewPending) || !!root.querySelector(reviewPending)) || matches.some((row) => !isVisible(row));
  return {
    value: {
      latestDate: Number.isFinite(latest) ? new Date(latest).toISOString().slice(0, 10) : null,
      recentCount: validDates.length || empty ? validDates.filter(({ day }) => day >= today - 29 * dayMs).length : null,
      incomplete: !empty && (loading || extraPages || total === null || total > dates.size || !dates.size || validDates.length < dates.size),
    },
    nodes: [...roots, ...visibleRows, ...foundDates.map(({ node }) => node)],
  };
}
