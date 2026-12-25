import type { ProfitInput, ProfitResult, ProfitSettings } from '../types';

export const round2 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const defaultProfitSettings: ProfitSettings = {
  exchangeRate: 1.58, vatRate: 0.21, commissionRate: 0.16,
  shippingMode: 'fixed', shippingRmb: 12, weightKg: null, productCount: 1, ratePerKg: null,
  market: 'RO', fulfillmentMode: 'fbe', localFeeRon: 0,
  settlementLossRate: 0.015, smallOrderThresholdRon: 250, includeSmallOrderFee: false,
  adRate: 0, geniusEnabled: true, geniusFeeRon: 3, storageFeeRon: 0,
};

function isNonNegative(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function calculateReturnLossRmb(grossRevenueRmb: number, returnLossRate: number): number {
  return grossRevenueRmb * returnLossRate;
}

function calculateBreakEvenPriceRon(input: ProfitInput, costsRmb: number, returnLossRate: number): number | null {
  const fixedRon = input.localFeeRon + (input.storageFeeRon ?? 0);
  const variableRon = ((1 / (1 + input.vatRate) - input.commissionRate - (input.adRate ?? 0)) *
    (1 - input.settlementLossRate) - returnLossRate) * input.exchangeRate;
  if (variableRon <= 0) return null;
  const boundaries = [0.01, 40, 50, 75, ...(input.includeSmallOrderFee ? [input.smallOrderThresholdRon] : [])]
    .filter(Number.isFinite).sort((left, right) => left - right);
  const candidates = boundaries.map((minimum, index) => {
    const maximum = boundaries[index + 1] ?? Infinity;
    const sample = minimum + 0.001;
    const geniusFee = input.geniusEnabled === false ? 0 : input.geniusFeeRon ?? 0;
    const smallRate = input.includeSmallOrderFee && sample < input.smallOrderThresholdRon ? 0.02 : 0;
    const denominator = variableRon - smallRate * input.exchangeRate * (1 - input.settlementLossRate);
    if (denominator <= 0) return Infinity;
    const numerator = costsRmb + (fixedRon + geniusFee) * input.exchangeRate * (1 - input.settlementLossRate);
    const price = Math.ceil(numerator / denominator * 100 - 1e-8) / 100;
    return price >= minimum && price < maximum ? price : Infinity;
  });
  return Math.min(...candidates) === Infinity ? null : Math.min(...candidates);
}

export function calculateProfit(input: ProfitInput): ProfitResult | null {
  const returnLossRate = input.returnLossRate ?? 0.05;
  const adRate = input.adRate ?? 0;
  const geniusFeeRon = input.geniusEnabled === false ? 0 : (input.geniusFeeRon ?? 0);
  const storageFeeRon = input.storageFeeRon ?? 0;
  if (!isNonNegative(input.priceRon) || input.priceRon === 0 || !isNonNegative(input.procurementRmb) ||
      !isNonNegative(input.exchangeRate) || input.exchangeRate === 0 || !isNonNegative(input.vatRate) || input.vatRate > 1 ||
      !isNonNegative(input.commissionRate) || input.commissionRate > 1 || !isNonNegative(adRate) || adRate > 1 ||
      !['fbm', 'fbe'].includes(input.fulfillmentMode) || !['RO', 'HU', 'BG'].includes(input.market) ||
      !isNonNegative(input.localFeeRon) || !isNonNegative(storageFeeRon) || !isNonNegative(geniusFeeRon) ||
      !isNonNegative(input.settlementLossRate) || input.settlementLossRate > 1 || !isNonNegative(returnLossRate) || returnLossRate > 1 ||
      !isNonNegative(input.smallOrderThresholdRon) || input.smallOrderThresholdRon === 0 || typeof input.includeSmallOrderFee !== 'boolean') return null;
  let shippingRmb: number;
  if (input.shippingMode === 'fixed' && isNonNegative(input.shippingRmb)) shippingRmb = input.shippingRmb;
  else if (input.shippingMode === 'weight' && isNonNegative(input.weightKg) && Number.isInteger(input.productCount) && input.productCount > 0 &&
      isNonNegative(input.ratePerKg)) shippingRmb = input.weightKg * input.ratePerKg / input.productCount;
  else if (input.shippingMode === 'volume') shippingRmb = input.shippingRmb;
  else return null;

  const priceNetRON = input.priceRon / (1 + input.vatRate);
  const commissionRon = priceNetRON * input.commissionRate;
  const adFeeRon = priceNetRON * adRate;
  const smallOrderFeeRate = input.includeSmallOrderFee && input.priceRon < input.smallOrderThresholdRon ? 0.02 : 0;
  if (input.commissionRate + adRate + smallOrderFeeRate > 1) return null;
  const smallOrderFeeRon = input.priceRon * smallOrderFeeRate;
  const sellerProceedsRON = priceNetRON - commissionRon - adFeeRon - input.localFeeRon - storageFeeRon - geniusFeeRon - smallOrderFeeRon;
  const settlementLossRon = sellerProceedsRON > 0 ? sellerProceedsRON * input.settlementLossRate : 0;
  const returnLossRon = input.priceRon * returnLossRate;
  const netProfitRmb = (sellerProceedsRON - settlementLossRon - returnLossRon) * input.exchangeRate - input.procurementRmb - shippingRmb;
  const netProfitRon = netProfitRmb / input.exchangeRate;
  const marginPercent = netProfitRmb / (input.priceRon * input.exchangeRate) * 100;
  const grossMarginPercent = netProfitRmb / (priceNetRON * input.exchangeRate) * 100;
  const costBasis = input.procurementRmb + shippingRmb + (input.localFeeRon + storageFeeRon + geniusFeeRon) * input.exchangeRate;
  const roiPercent = costBasis > 0 ? netProfitRmb / costBasis * 100 : null;
  const settlementLossRmb = settlementLossRon * input.exchangeRate;
  const returnLossRmb = returnLossRon * input.exchangeRate;
  if (![shippingRmb, netProfitRmb, netProfitRon, marginPercent, grossMarginPercent, settlementLossRmb, returnLossRmb, roiPercent ?? 0].every(Number.isFinite)) return null;
  const breakEvenPriceRon = calculateBreakEvenPriceRon(input, input.procurementRmb + shippingRmb, returnLossRate);
  return { netProfitRmb, netProfitRon, marginPercent, grossMarginPercent, roiPercent, breakEvenPriceRon, shippingRmb,
    vatRon: input.priceRon - priceNetRON, commissionRon, smallOrderFeeRate, localFeeRon: input.localFeeRon,
    adFeeRon, geniusFeeRon, storageFeeRon, clearanceFeeRon: 0, returnLossRmb, settlementLossRmb, netRemittanceRmb: sellerProceedsRON * input.exchangeRate,
    status: netProfitRmb < 0 ? 'loss' : marginPercent >= 20 ? 'high' : 'low' };
}
