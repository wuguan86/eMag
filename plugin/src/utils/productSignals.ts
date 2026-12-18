import type { EmagPrice } from '../types';

export function formatPagePrice(price: EmagPrice): string {
  const decimals = price.currency === 'HUF' && Number.isInteger(price.amount) ? 0 : 2;
  return `${price.amount.toFixed(decimals)} ${price.currency}`;
}
