import { emagMarketFromUrl } from '../../utils/emagMarket';
import { productIdFromUrl } from '../../utils/structuredProduct';

export function listingMarketFromUrl(url: string) {
  const market = emagMarketFromUrl(url);
  if (!market || productIdFromUrl(url)) return null;
  const { pathname } = new URL(url);
  return /^\/(?:search(?:\/|$)|.+\/c(?:\/|$))/i.test(pathname) ? market : null;
}
