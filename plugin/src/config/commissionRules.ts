import romaniaCommissionConfig from './commission-ro.json';
import { normalizeReference } from '../utils/productMetadata';

interface RuntimeCategoryCommission {
  id: number;
  name: string;
  levels: string[];
  commission: number;
}

interface CommissionMatch {
  rate: number;
  category: string | null;
  categoryId: number | null;
}

const categoryCommissions: RuntimeCategoryCommission[] = romaniaCommissionConfig.categories;
const commissionById = new Map(categoryCommissions.map((entry) => [entry.id, entry]));
const normalizedCategories = categoryCommissions.map((entry) => ({
  entry,
  name: normalizeReference(entry.name),
  levels: entry.levels.map(normalizeReference),
}));

function matchBreadcrumbCategory(breadcrumbs: readonly string[] | null) {
  const normalizedBreadcrumbs = (breadcrumbs ?? []).map(normalizeReference);
  for (let breadcrumbIndex = normalizedBreadcrumbs.length - 1; breadcrumbIndex >= 0; breadcrumbIndex -= 1) {
    const normalizedBreadcrumb = normalizedBreadcrumbs[breadcrumbIndex];
    // 新表的类目名可能与旧面包屑的上级同名，优先采用唯一的类目名，再用旧层级兼容商品页。
    const namedMatches = normalizedCategories.filter(({ name }) => name === normalizedBreadcrumb);
    if (namedMatches.length === 1) return namedMatches[0].entry;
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
    ? { rate: match.commission, category: match.name, categoryId: match.id }
    : { rate: 0.16, category: null, categoryId: null };
}
