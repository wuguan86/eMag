import type { EmagCurrency } from '../../types';
import { sharePercent } from './listingMarket';
import type { ListingProduct } from './listingProduct';

interface PriceTotals {
  productCount: number;
  reviews: number;
}

export function calculateListingPriceBands(products: readonly ListingProduct[], totalReviews: number) {
  const currencies = new Map<EmagCurrency, Map<number, PriceTotals>>();
  for (const { price, reviewCount } of products) {
    if (!price) continue;
    const amounts = currencies.get(price.currency) ?? new Map<number, PriceTotals>();
    currencies.set(price.currency, amounts);
    const totals = amounts.get(price.amount) ?? { productCount: 0, reviews: 0 };
    totals.productCount++;
    totals.reviews += reviewCount ?? 0;
    amounts.set(price.amount, totals);
  }

  const bands = [...currencies].flatMap(([currency, amounts]) => {
    const prices = [...amounts].sort(([left], [right]) => left - right);
    const currencyProductCount = prices.reduce((total, [, price]) => total + price.productCount, 0);
    const currencyReviews = prices.reduce((total, [, price]) => total + price.reviews, 0);
    const bandCount = Math.min(prices.length, currencyProductCount >= 25 ? 5 : 4);
    let nextPrice = 0;
    let assignedProducts = 0;

    return Array.from({ length: bandCount }, (_, bandIndex) => {
      const min = prices[nextPrice][0];
      let productCount = 0;
      let reviews = 0;
      // 以商品数分位切分，同价商品保持在同一档，并为剩余档位保留不同价格。
      const target = currencyProductCount * (bandIndex + 1) / bandCount;
      const limit = prices.length - (bandCount - bandIndex - 1);
      do {
        const [, totals] = prices[nextPrice++];
        productCount += totals.productCount;
        reviews += totals.reviews;
        assignedProducts += totals.productCount;
      } while (nextPrice < limit && (bandIndex === bandCount - 1 || assignedProducts < target));

      const averageReviews = reviews / productCount;
      return { currency, min, max: prices[nextPrice - 1][0], productCount, averageReviews,
        productShare: sharePercent(productCount, products.length), reviewShare: sharePercent(reviews, totalReviews),
        belowCurrencyAverage: averageReviews < currencyReviews / currencyProductCount };
    });
  });

  return bands.map(({ belowCurrencyAverage, ...band }) => ({
    ...band,
    // 需求权重至少达到各档均分水平，且平均评论低于同币种有价商品的均值。
    opportunity: band.reviewShare >= 100 / bands.length && belowCurrencyAverage,
  }));
}
