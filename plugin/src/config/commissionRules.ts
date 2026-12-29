import runtimeConfig from './fbe-runtime.json';
import { normalizeReference } from '../utils/productMetadata';

interface RuntimeCategoryCommission {
  id: number;
  levels: Array<string | null>;
  commission: number;
}

interface CommissionMatch {
  rate: number;
  category: string | null;
  categoryId: number | null;
}

const categoryCommissions = runtimeConfig.category_commissions as RuntimeCategoryCommission[];
const commissionById = new Map(categoryCommissions.map((entry) => [entry.id, entry]));
const normalizedCategories = categoryCommissions.map((entry) => ({
  entry,
  levels: entry.levels.map((level) => level ? normalizeReference(level) : null),
}));

function categoryLabel(levels: Array<string | null>) {
  return [...levels].reverse().find((level) => level !== null) ?? null;
}

function matchBreadcrumbCategory(breadcrumbs: readonly string[] | null) {
  const normalizedBreadcrumbs = (breadcrumbs ?? []).map(normalizeReference);
  for (let breadcrumbIndex = normalizedBreadcrumbs.length - 1; breadcrumbIndex >= 0; breadcrumbIndex -= 1) {
    const normalizedBreadcrumb = normalizedBreadcrumbs[breadcrumbIndex];
    for (let levelIndex = 3; levelIndex >= 0; levelIndex -= 1) {
      const matches = normalizedCategories.filter(({ levels }) => levels[levelIndex] === normalizedBreadcrumb);
      if (!matches.length) continue;
      const scored = matches.map((candidate) => {
        let contextScore = 0;
        for (let breadcrumbParent = breadcrumbIndex - 1, levelParent = levelIndex - 1;
          breadcrumbParent >= 0 && levelParent >= 0; breadcrumbParent -= 1, levelParent -= 1) {
          if (candidate.levels[levelParent] !== normalizedBreadcrumbs[breadcrumbParent]) break;
          contextScore += 1;
        }
        return { candidate, contextScore };
      });
      const bestScore = Math.max(...scored.map(({ contextScore }) => contextScore));
      const bestMatches = scored.filter(({ contextScore }) => contextScore === bestScore).map(({ candidate }) => candidate.entry);
      if (new Set(bestMatches.map(({ commission }) => commission)).size === 1) return bestMatches[0];
    }
  }
  return null;
}

export function matchCommission(breadcrumbs: readonly string[] | null, categoryLeafId: number | null = null): CommissionMatch {
  const byId = categoryLeafId === null ? null : commissionById.get(categoryLeafId) ?? null;
  const match = byId ?? matchBreadcrumbCategory(breadcrumbs);
  return match
    ? { rate: match.commission, category: categoryLabel(match.levels), categoryId: match.id }
    : { rate: 0.16, category: null, categoryId: null };
}

export const marketVatRates = { RO: 0.21, HU: 0.27, BG: 0.20 } as const;
