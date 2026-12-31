import { calculateProfit, defaultProfitSettings, round2 } from '../../plugin/src/utils/profit';
import type { ProfitInput, ProfitSettings } from '../../plugin/src/types';
import { marketCurrencies, marketVatRates } from '../../plugin/src/utils/emagMarket';
import { findFbeOrderMatch, estimateStorageFeeRon, volumeM3FromDimensions } from '../../plugin/src/config/fbeRates';
import { geniusBands, geniusFeeForPrice } from '../../plugin/src/config/geniusRates';

export type Market = keyof typeof marketCurrencies;
export type FeeTool = 'commission' | 'storage' | 'fbe' | 'genius' | 'profit';

export function initialFees(market: Market = 'RO') {
  const ro = market === 'RO';
  return {
    market, price: ro ? '89.99' : '', vat: String(round2(marketVatRates[market] * 100)),
    exchange: ro ? '1.58' : '', procurement: ro ? '28' : '', shipping: '12',
    category: '', commission: ro ? '16' : '', ad: '0', settlement: '1.5', returns: '5', target: '20',
    length: '20', width: '15', height: '5', weight: '0.5', days: '60', month: '1', count: '1',
    autoFbe: ro, autoStorage: ro, autoGenius: ro, geniusEnabled: ro,
    fbe: '', storage: '', genius: '',
  };
}
export type Fees = ReturnType<typeof initialFees>;
export type Change = (values: Partial<Fees>) => void;
const transferKey = 'emag.profit.transfer.v1';

export function openProfit(values: Fees) {
  sessionStorage.setItem(transferKey, JSON.stringify(values));
  window.location.assign('/tools/profit-calculator/');
}

export function readTransfer(): Fees | null {
  const saved = sessionStorage.getItem(transferKey);
  if (!saved) return null;
  sessionStorage.removeItem(transferKey);
  const data = JSON.parse(saved);
  if (!['RO','BG','HU'].includes(data?.market) ||
      !Object.entries(initialFees()).every(([key, value]) => typeof data[key] === typeof value)) {
    throw new Error('费用格式无效');
  }
  return data;
}

export function amount(value: string, max = Infinity) {
  const parsed = Number(value);
  return value.trim() && Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : NaN;
}

export type Shipping = {
  mode: ProfitSettings['shippingMode'];
  weight: string | null;
  volume: string | null;
  perKg: string;
  perM3: string;
};

export const initialShipping: Shipping = {
  mode: defaultProfitSettings.shippingMode, weight: null, volume: null, perKg: '', perM3: '',
};

export function estimateShipping(values: Fees, shipping: Shipping, volume: number | null) {
  const quantity = amount(values.count);
  const count = Number.isSafeInteger(quantity) && quantity > 0 ? quantity : NaN;
  const byWeight = shipping.mode === 'weight';
  const unit = byWeight ? amount(values.weight) : volume;
  // 运单可包含外箱和抛重，手填的整批计费量不回写单件规格。
  const estimated = unit && unit > 0 ? Number((unit * count).toPrecision(12)) : NaN;
  const manual = byWeight ? shipping.weight : shipping.volume;
  const total = manual === null ? estimated : amount(manual);
  const rate = amount(byWeight ? shipping.perKg : shipping.perM3);
  const batchCost = shipping.mode === 'fixed' ? amount(values.shipping)
    : byWeight && total === 0 ? NaN : total * rate;
  return { estimated, manual, single: batchCost / count };
}

// 每次只改变一条边，按毫米试算 2 cm 内的首次降档；保持重量和其他两边不变。
export function packageSaving(values: Fees, currentFee: number) {
  const sides: [number, number, number] = [Number(values.length), Number(values.width), Number(values.height)];
  for (let mm = 1; mm <= 20; mm++) {
    for (const [index, side] of sides.entries()) {
      const candidate: typeof sides = [...sides];
      candidate[index] = round2(side - mm / 10);
      const match = findFbeOrderMatch(...candidate, Number(values.weight));
      if (match && match.orderFeeRon < currentFee) {
        return { side: ['长', '宽', '高'][index], size: candidate[index], savings: currentFee - match.orderFeeRon, plc: match.plc };
      }
    }
  }
  return null;
}

export function estimate(values: Fees) {
  const ro = values.market === 'RO';
  const currency = marketCurrencies[values.market];
  const dimensions = [amount(values.length), amount(values.width), amount(values.height)] as const;
  const volume = volumeM3FromDimensions(...dimensions);
  const band = ro ? findFbeOrderMatch(...dimensions, amount(values.weight)) : null;
  const month = amount(values.month, 12);
  const storageAt = (days: number) => ro && Number.isInteger(month) && Number.isSafeInteger(days)
    ? estimateStorageFeeRon(volume, days, month) ?? NaN : NaN;
  const price = amount(values.price);
  const vat = amount(values.vat, 100) / 100;
  const rate = amount(values.commission, 100) / 100;
  const commission = price > 0 ? price / (1 + vat) * rate : NaN;
  const fbe = ro && values.autoFbe ? band?.orderFeeRon ?? NaN : amount(values.fbe);
  const storage = ro && values.autoStorage ? storageAt(amount(values.days)) : amount(values.storage);
  const genius = !values.geniusEnabled ? 0 : ro && values.autoGenius
    ? price > 0 ? geniusFeeForPrice(price) : NaN : amount(values.genius);
  const input = {
    ...defaultProfitSettings, market: values.market, currency, priceRon: price, vatRate: vat,
    commissionRate: rate, procurementRmb: amount(values.procurement), shippingRmb: amount(values.shipping),
    exchangeRate: amount(values.exchange), settlementLossRate: amount(values.settlement, 100) / 100,
    returnLossRate: amount(values.returns, 100) / 100, adRate: amount(values.ad, 100) / 100,
    localFeeRon: fbe, storageFeeRon: storage, geniusEnabled: values.geniusEnabled, geniusFeeRon: genius,
  };
  return { input, currency, volume, band, storageAt, commission, fbe, storage, genius };
}

// Genius 跳档会使利润突然降低。逐档查找并代回原公式验证，避免跨档反推漏掉更低的可行售价。
export function minimumPrice(input: ProfitInput, autoGenius: boolean, target: number) {
  if (!Number.isFinite(target)) return null;
  const bands = autoGenius && input.geniusEnabled && input.market === 'RO'
    ? geniusBands : [{ minimum: 0, fee: input.geniusFeeRon }];
  for (const [index, band] of bands.entries()) {
    const reachesTarget = (cents: number) => {
      const result = calculateProfit({ ...input, priceRon: cents / 100, geniusFeeRon: band.fee });
      return result !== null && result.marginPercent + 1e-10 >= target;
    };
    let low = Math.max(1, band.minimum * 100);
    const ceiling = bands[index + 1]?.minimum;
    let high = ceiling ? ceiling * 100 - 1 : low;
    if (!ceiling) {
      while (!reachesTarget(high) && high < Number.MAX_SAFE_INTEGER) high = Math.min(high * 2, Number.MAX_SAFE_INTEGER);
    }
    if (!reachesTarget(high)) continue;
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (reachesTarget(middle)) high = middle;
      else low = middle + 1;
    }
    return low / 100;
  }
  return null;
}

export function money(value: number | null, unit: string) {
  return value === null || !Number.isFinite(value) ? '—' : value.toFixed(2) + ' ' + unit;
}
