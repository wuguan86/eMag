import type { EmagCurrency, ProfitSettings } from '../types';

export const marketCurrencies = { RO: 'RON', BG: 'EUR', HU: 'HUF' } as const satisfies Record<ProfitSettings['market'], EmagCurrency>;
export const marketVatRates = { RO: 0.21, BG: 0.20, HU: 0.27 } as const;

export function emagMarketFromUrl(url: string): ProfitSettings['market'] | null {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' && protocol !== 'http:') return null;
    const domain = /^(?:www\.)?emag\.(ro|bg|hu)$/.exec(hostname)?.[1];
    return domain ? domain.toUpperCase() as ProfitSettings['market'] : null;
  } catch { return null; }
}
