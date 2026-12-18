import type { EmagCurrency, ProfitSettings } from '../types';

export const marketCurrencies = { RO: 'RON', BG: 'BGN', HU: 'HUF' } as const satisfies Record<ProfitSettings['market'], EmagCurrency>;

export function emagMarketFromUrl(url: string): ProfitSettings['market'] | null {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' && protocol !== 'http:') return null;
    const domain = /^(?:www\.)?emag\.(ro|bg|hu)$/.exec(hostname)?.[1];
    return domain ? domain.toUpperCase() as ProfitSettings['market'] : null;
  } catch { return null; }
}
