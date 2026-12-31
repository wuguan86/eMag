import type { ProfitInput, ProfitResult, ProfitSettings } from '../types';
import { marketCurrencies } from './emagMarket';
import { geniusBands } from '../config/geniusRates';

export const round2 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const defaultProfitSettings: ProfitSettings = {
  exchangeRate: 1.58, vatRate: 0.21, commissionRate: 0.16,
  shippingMode: 'fixed', shippingRmb: 12, weightKg: null, productCount: 1, ratePerKg: null,
  market: 'RO', fulfillmentMode: 'fbe', localFeeRon: 0,
  settlementLossRate: 0.015,
  adRate: 0, geniusEnabled: true, geniusFeeRon: 3, storageFeeRon: 0,
};

function isNonNegative(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function calculateReturnLossRmb(grossRevenueRmb: number, returnLossRate: number): number {
  return grossRevenueRmb * returnLossRate;
}

export function profitCurrency(input: ProfitInput | ProfitSettings): ProfitSettings['currency'] {
  return input.currency ?? marketCurrencies[input.market];
}

function calculateBreakEvenPriceRon(input: ProfitInput, costsRmb: number, returnLossRate: number): number | null {
  const geniusFeeLocal = input.geniusEnabled === false ? 0 : input.geniusFeeRon ?? 0;
  const fixedLocal = input.localFeeRon + (input.storageFeeRon ?? 0) + geniusFeeLocal;
  // 预估净利润先将含税售价还原为不含税售价，再扣佣金和广告，随后按平台费后的净回款扣结汇损耗。
  const sellerProceedsFactor = (1 - input.commissionRate - (input.adRate ?? 0)) / (1 + input.vatRate);
  const netProfitFactor = sellerProceedsFactor * (1 - input.settlementLossRate) - returnLossRate;
  if (netProfitFactor <= 0) return null;
  const fixedCostAfterSettlementLocal = fixedLocal * (1 - input.settlementLossRate);
  const totalCostLocal = costsRmb / input.exchangeRate;
  return (totalCostLocal + fixedCostAfterSettlementLocal) / netProfitFactor;
}

export function calculateProfit(input: ProfitInput): ProfitResult | null {
  const currency = profitCurrency(input)!;
  const returnLossRate = input.returnLossRate ?? 0.05;
  const adRate = input.adRate ?? 0;
  const geniusFeeRon = input.geniusEnabled === false ? 0 : (input.geniusFeeRon ?? 0);
  const storageFeeRon = input.storageFeeRon ?? 0;
  if (!isNonNegative(input.priceRon) || input.priceRon === 0 || !isNonNegative(input.procurementRmb) ||
      !isNonNegative(input.exchangeRate) || input.exchangeRate === 0 || !isNonNegative(input.vatRate) || input.vatRate > 1 ||
      !isNonNegative(input.commissionRate) || input.commissionRate > 1 || !isNonNegative(adRate) || adRate > 1 ||
      !['fbm', 'fbe'].includes(input.fulfillmentMode) || !['RO', 'HU', 'BG'].includes(input.market) ||
      !isNonNegative(input.localFeeRon) || !isNonNegative(storageFeeRon) || !isNonNegative(geniusFeeRon) ||
      !isNonNegative(input.settlementLossRate) || input.settlementLossRate > 1 || !isNonNegative(returnLossRate) || returnLossRate > 1) return null;
  let shippingRmb: number;
  if (input.shippingMode === 'fixed' && isNonNegative(input.shippingRmb)) shippingRmb = input.shippingRmb;
  else if (input.shippingMode === 'weight' && isNonNegative(input.weightKg) && Number.isInteger(input.productCount) && input.productCount > 0 &&
      isNonNegative(input.ratePerKg)) shippingRmb = input.weightKg * input.ratePerKg / input.productCount;
  else if (input.shippingMode === 'volume') shippingRmb = input.shippingRmb;
  else return null;

  const priceNetLocal = input.priceRon / (1 + input.vatRate);
  const commissionLocal = priceNetLocal * input.commissionRate;
  const adFeeLocal = priceNetLocal * adRate;
  const sellerProceedsLocal = priceNetLocal - commissionLocal - adFeeLocal - input.localFeeRon - storageFeeRon - geniusFeeRon;
  const settlementLossLocal = sellerProceedsLocal > 0 ? sellerProceedsLocal * input.settlementLossRate : 0;
  const returnLossLocal = input.priceRon * returnLossRate;
  const calculatedNetProfitRmb = (sellerProceedsLocal - settlementLossLocal - returnLossLocal) * input.exchangeRate - input.procurementRmb - shippingRmb;
  // 精确盈亏平衡解会受 IEEE-754 浮点误差影响，将接近零的残差归零，避免界面显示极小负数。
  const netProfitRmb = Math.abs(calculatedNetProfitRmb) < 1e-10 ? 0 : calculatedNetProfitRmb;
  const netProfitRon = netProfitRmb / input.exchangeRate;
  const marginPercent = netProfitRmb / (input.priceRon * input.exchangeRate) * 100;
  const grossMarginPercent = netProfitRmb / (priceNetLocal * input.exchangeRate) * 100;
  const costBasis = input.procurementRmb + shippingRmb + (input.localFeeRon + storageFeeRon + geniusFeeRon) * input.exchangeRate;
  const roiPercent = costBasis > 0 ? netProfitRmb / costBasis * 100 : null;
  const settlementLossRmb = settlementLossLocal * input.exchangeRate;
  const returnLossRmb = returnLossLocal * input.exchangeRate;
  if (![shippingRmb, netProfitRmb, netProfitRon, marginPercent, grossMarginPercent, settlementLossRmb, returnLossRmb, roiPercent ?? 0].every(Number.isFinite)) return null;
  const breakEvenPriceRon = calculateBreakEvenPriceRon(input, input.procurementRmb + shippingRmb, returnLossRate);
  return { currency, netProfitRmb, netProfitRon: netProfitRmb / input.exchangeRate, marginPercent, grossMarginPercent, roiPercent, breakEvenPriceRon, shippingRmb,
    vatRon: input.priceRon - priceNetLocal, commissionRon: commissionLocal, localFeeRon: input.localFeeRon,
    adFeeRon: adFeeLocal, geniusFeeRon, storageFeeRon, clearanceFeeRon: 0, returnLossRmb, settlementLossRmb, netRemittanceRmb: sellerProceedsLocal * input.exchangeRate,
    status: netProfitRmb < 0 ? 'loss' : marginPercent >= 20 ? 'high' : 'low' };
}

export function findMaximumProcurementRmb(input: ProfitInput, targetMarginRate: number): number | null {
  if (!Number.isFinite(targetMarginRate) || targetMarginRate < 0 || targetMarginRate > 1) return null;
  const resultWithoutProcurement = calculateProfit({ ...input, procurementRmb: 0 });
  if (!resultWithoutProcurement) return null;
  const targetProfitRmb = input.priceRon! * input.exchangeRate * targetMarginRate;
  const maximumInRmb = resultWithoutProcurement.netProfitRmb - targetProfitRmb;
  if (maximumInRmb < 0) return null;
  const roundedMaximum = Math.floor((maximumInRmb + Number.EPSILON) * 100) / 100;
  const candidate = { ...input, procurementRmb: roundedMaximum };
  return (calculateProfit(candidate)?.marginPercent ?? -Infinity) + 1e-9 >= targetMarginRate * 100 ? roundedMaximum : null;
}

// 反推最低售价时按分枚举，逐档验证 Genius 费率变化，确保返回价满足目标净利率。
export function minimumPrice(input: ProfitInput, autoGenius: boolean, target: number): number | null {
  if (!Number.isFinite(target) || target < 0 || target > 100) return null;
  const bands = autoGenius && input.geniusEnabled && input.market === 'RO'
    ? geniusBands : [{ minimum: 0, fee: input.geniusFeeRon ?? 0 }];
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
