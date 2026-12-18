import type { ProfitInput, ProfitResult, ProfitSettings } from '../types';

export const defaultProfitSettings: ProfitSettings = {
  exchangeRate: 1.58, vatRate: 0.21, commissionRate: 0.16,
  shippingMode: 'fixed', shippingRmb: 12, weightKg: null, ratePerKg: null,
  market: 'RO', fulfillmentMode: 'fbm', localFeeRon: 0,
  settlementLossRate: 0.015, smallOrderThresholdRon: 250, includeSmallOrderFee: false,
};

function isNonNegative(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function calculateReturnLossRmb(grossRevenueRmb: number, returnLossRate: number): number {
  return grossRevenueRmb * returnLossRate;
}

function calculateBreakEvenPriceRon(input: ProfitInput, fixedCostsRmb: number, returnLossRate: number): number | null {
  const regimePrice = (feeRate: number, minCents: number, maxCents: number) => {
    if (input.commissionRate + feeRate > 1) return null;
    const incomePerRon = ((1 / (1 + input.vatRate) - input.commissionRate - feeRate)
      * (1 - input.settlementLossRate) - returnLossRate) * input.exchangeRate;
    if (incomePerRon < 0 || (incomePerRon === 0 && fixedCostsRmb > 0)) return null;
    const requiredCents = incomePerRon === 0 ? 0 : fixedCostsRmb / incomePerRon * 100;
    // 仅消除整分附近的浮点误差，实际最低售价仍须向上取整到分。
    const cents = Math.max(minCents, Math.ceil(requiredCents - Math.min(1e-7, Math.abs(requiredCents) * Number.EPSILON * 4)));
    return Number.isSafeInteger(cents) && cents <= maxCents ? cents / 100 : null;
  };
  if (!input.includeSmallOrderFee) return regimePrice(0, 1, Infinity);
  // 门槛以下才有 2% 附加费；精确按分判断该区间内是否存在可成交的盈亏平衡价。
  const roundedThreshold = Math.round(input.smallOrderThresholdRon * 100);
  const thresholdCents = roundedThreshold / 100 >= input.smallOrderThresholdRon ? roundedThreshold : roundedThreshold + 1;
  return regimePrice(0.02, 1, thresholdCents - 1) ?? regimePrice(0, Math.max(1, thresholdCents), Infinity);
}

export function calculateProfit(input: ProfitInput): ProfitResult | null {
  const returnLossRate = input.returnLossRate === undefined ? 0 : input.returnLossRate;
  const fbmClearanceFeeRon = input.fbmClearanceFeeRon === undefined ? 0 : input.fbmClearanceFeeRon;
  if (!isNonNegative(input.priceRon) || input.priceRon === 0 ||
      !isNonNegative(input.procurementRmb) || !isNonNegative(input.exchangeRate) || input.exchangeRate === 0 ||
      !isNonNegative(input.vatRate) || input.vatRate > 1 ||
      !isNonNegative(input.commissionRate) || input.commissionRate > 1) return null;
  if (!['fbm', 'fbe'].includes(input.fulfillmentMode) || !['RO', 'HU', 'BG'].includes(input.market)
      || !isNonNegative(input.localFeeRon) || !isNonNegative(input.settlementLossRate) || input.settlementLossRate > 1
      || !isNonNegative(returnLossRate) || returnLossRate > 1 || !isNonNegative(fbmClearanceFeeRon)
      || !isNonNegative(input.smallOrderThresholdRon) || input.smallOrderThresholdRon === 0
      || typeof input.includeSmallOrderFee !== 'boolean') return null;
  const smallOrderFeeRate = input.includeSmallOrderFee && input.priceRon < input.smallOrderThresholdRon ? 0.02 : 0;
  if (input.commissionRate + smallOrderFeeRate > 1) return null;

  let shippingRmb: number;
  if (input.shippingMode === 'fixed' && isNonNegative(input.shippingRmb)) shippingRmb = input.shippingRmb;
  else if (input.shippingMode === 'weight' && isNonNegative(input.weightKg) && isNonNegative(input.ratePerKg)) {
    shippingRmb = input.weightKg * input.ratePerKg;
  } else return null;

  // 含税售价先扣 RON 费用并结汇，再扣人民币采购、头程和按含税销售额计提的退货损耗。
  const grossRevenueRmb = input.priceRon * input.exchangeRate;
  const salesExcludingVatRon = input.priceRon / (1 + input.vatRate);
  const vatRon = input.priceRon - salesExcludingVatRon;
  const commissionRon = input.priceRon * (input.commissionRate + smallOrderFeeRate);
  const clearanceFeeRon = input.fulfillmentMode === 'fbm' ? fbmClearanceFeeRon : 0;
  const localCostsRmb = (input.localFeeRon + clearanceFeeRon) * input.exchangeRate;
  const goodsAndShippingRmb = input.procurementRmb + shippingRmb;
  const beforeSettlementRmb = (salesExcludingVatRon - commissionRon - input.localFeeRon - clearanceFeeRon) * input.exchangeRate;
  const settlementLossRmb = beforeSettlementRmb * input.settlementLossRate;
  const netRemittanceRmb = beforeSettlementRmb * (1 - input.settlementLossRate);
  const returnLossRmb = calculateReturnLossRmb(grossRevenueRmb, returnLossRate);
  const netProfitRmb = netRemittanceRmb - goodsAndShippingRmb - returnLossRmb;
  const netProfitRon = netProfitRmb / input.exchangeRate;
  const marginPercent = netProfitRmb / grossRevenueRmb * 100;
  const salesExcludingVatRmb = salesExcludingVatRon * input.exchangeRate;
  const grossMarginPercent = (salesExcludingVatRmb - goodsAndShippingRmb) / salesExcludingVatRmb * 100;
  const costBasisRmb = goodsAndShippingRmb + localCostsRmb;
  const roiPercent = costBasisRmb > 0 ? netProfitRmb / costBasisRmb * 100 : null;
  if (![shippingRmb, grossRevenueRmb, vatRon, commissionRon, beforeSettlementRmb,
    settlementLossRmb, netRemittanceRmb, returnLossRmb, netProfitRmb, netProfitRon,
    marginPercent, grossMarginPercent, costBasisRmb, roiPercent ?? 0].every(Number.isFinite)) return null;
  const breakEvenPriceRon = calculateBreakEvenPriceRon(input,
    goodsAndShippingRmb + localCostsRmb * (1 - input.settlementLossRate), returnLossRate);
  return { netProfitRmb, netProfitRon, marginPercent, grossMarginPercent, roiPercent, breakEvenPriceRon,
    shippingRmb, vatRon, commissionRon, smallOrderFeeRate,
    localFeeRon: input.localFeeRon, clearanceFeeRon, returnLossRmb, settlementLossRmb, netRemittanceRmb,
    status: netProfitRmb < 0 ? 'loss' : marginPercent >= 20 ? 'high' : 'low' };
}
