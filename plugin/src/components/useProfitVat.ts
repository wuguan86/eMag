import { marketVatRates } from '../config/commissionRules';
import { isNonnegative, useLocalValue } from '../storage/hooks';
import type { ProfitSettings } from '../types';
import { emagMarketFromUrl } from '../utils/emagMarket';

type Market = ProfitSettings['market'];
type VatPreference = Pick<ProfitSettings, 'market' | 'vatRate'>;
const validMarket = (value: unknown): value is Market => value === 'RO' || value === 'HU' || value === 'BG';
const validRate = (value: unknown): value is number => isNonnegative(value) && value <= 1;
const validPreference = (value: unknown): value is VatPreference | null => value === null ||
  (typeof value === 'object' && 'market' in value && validMarket(value.market) && 'vatRate' in value && validRate(value.vatRate));

export function useProfitVat(url: string) {
  const pageMarket = emagMarketFromUrl(url) ?? 'RO';
  const [legacyMarket] = useLocalValue('profit.market', 'RO', validMarket);
  const [legacyRate] = useLocalValue('profit.vatRate', marketVatRates.RO, validRate);
  const [preference, setPreference] = useLocalValue<VatPreference | null>(`profit.vatReference.${pageMarket}`, null, validPreference);
  // 首次按域名初始化。旧版 RO 的手填税率可以继承，其他站点使用独立的参考设置。
  const market = preference?.market ?? pageMarket;
  const vatRate = preference?.vatRate ?? (pageMarket === 'RO' && legacyMarket === 'RO' ? legacyRate : marketVatRates[pageMarket]);
  return {
    market, pageMarket, vatRate,
    setMarket: (next: Market) => setPreference({ market: next, vatRate: marketVatRates[next] }),
    setVatRate: (next: number) => setPreference({ market, vatRate: next }),
  };
}
