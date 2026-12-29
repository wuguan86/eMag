import type { ProfitInput, ProfitResult, ProfitSettings } from '../types';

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

function calculateBreakEvenPriceRon(input: ProfitInput, costsRmb: number, returnLossRate: number): number | null {
  const geniusFeeRon = input.geniusEnabled === false ? 0 : input.geniusFeeRon ?? 0;
  const fixedRon = input.localFeeRon + (input.storageFeeRon ?? 0) + geniusFeeRon;
  // 预估净利润先将含税售价还原为不含税售价，再扣佣金和广告，随后按平台费后的净回款扣结汇损耗。
  const sellerProceedsFactor = (1 - input.commissionRate - (input.adRate ?? 0)) / (1 + input.vatRate);
  const netProfitFactor = sellerProceedsFactor * (1 - input.settlementLossRate) - returnLossRate;
  if (netProfitFactor <= 0) return null;
  const fixedCostAfterSettlementRon = fixedRon * (1 - input.settlementLossRate);
  const totalCostRon = costsRmb / input.exchangeRate;
  return (totalCostRon + fixedCostAfterSettlementRon) / netProfitFactor;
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
      !isNonNegative(input.settlementLossRate) || input.settlementLossRate > 1 || !isNonNegative(returnLossRate) || returnLossRate > 1) return null;
  let shippingRmb: number;
  if (input.shippingMode === 'fixed' && isNonNegative(input.shippingRmb)) shippingRmb = input.shippingRmb;
  else if (input.shippingMode === 'weight' && isNonNegative(input.weightKg) && Number.isInteger(input.productCount) && input.productCount > 0 &&
      isNonNegative(input.ratePerKg)) shippingRmb = input.weightKg * input.ratePerKg / input.productCount;
  else if (input.shippingMode === 'volume') shippingRmb = input.shippingRmb;
  else return null;

  const priceNetRON = input.priceRon / (1 + input.vatRate);
  const commissionRon = priceNetRON * input.commissionRate;
  const adFeeRon = priceNetRON * adRate;
  const sellerProceedsRON = priceNetRON - commissionRon - adFeeRon - input.localFeeRon - storageFeeRon - geniusFeeRon;
  const settlementLossRon = sellerProceedsRON > 0 ? sellerProceedsRON * input.settlementLossRate : 0;
  const returnLossRon = input.priceRon * returnLossRate;
  const calculatedNetProfitRmb = (sellerProceedsRON - settlementLossRon - returnLossRon) * input.exchangeRate - input.procurementRmb - shippingRmb;
  // 精确盈亏平衡解会受 IEEE-754 浮点误差影响，将接近零的残差归零，避免界面显示极小负数。
  const netProfitRmb = Math.abs(calculatedNetProfitRmb) < 1e-10 ? 0 : calculatedNetProfitRmb;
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
    vatRon: input.priceRon - priceNetRON, commissionRon, localFeeRon: input.localFeeRon,
    adFeeRon, geniusFeeRon, storageFeeRon, clearanceFeeRon: 0, returnLossRmb, settlementLossRmb, netRemittanceRmb: sellerProceedsRON * input.exchangeRate,
    status: netProfitRmb < 0 ? 'loss' : marginPercent >= 20 ? 'high' : 'low' };
}
