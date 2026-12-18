import type { ProductField, ProductSnapshot } from '../types';
import { emagMarketFromUrl } from './emagMarket';

export const requiredProductFields: readonly ProductField[] = ['title', 'imageUrl', 'priceRon', 'sellerName', 'otherOfferCount'];

export function missingProductFields(product: ProductSnapshot): ProductField[] {
  const market = emagMarketFromUrl(product.url);
  return requiredProductFields.filter((field) => product[field] === null && (field !== 'priceRon' || market === 'RO' || market === null));
}

export function isAwaitingProductContent(product: ProductSnapshot): boolean {
  return product.title === null && product.imageUrl === null && product.priceRon === null
    && product.sellerName === null && product.otherOfferCount === null;
}
