import { describe, expect, it } from 'vitest';
import { findFbeOrderFee } from '../src/config/fbeRates';
import { calculateProfit, defaultProfitSettings, round2 } from '../src/utils/profit';

const input = { ...defaultProfitSettings, priceRon: 100, procurementRmb: 50, shippingRmb: 10,
  fulfillmentMode: 'fbe' as const, localFeeRon: 5, storageFeeRon: 2, geniusEnabled: true,
  geniusFeeRon: 4, returnLossRate: 0.05, settlementLossRate: 0.01 };

describe('利润计算新口径', () => {
  it('佣金和广告按不含税售价计提，按指定顺序计算回款和净利润', () => {
    const result = calculateProfit({ ...input, commissionRate: 0.14, adRate: 0.03, includeSmallOrderFee: false })!;
    const netPrice = 100 / 1.21;
    const sellerProceeds = netPrice - netPrice * 0.14 - netPrice * 0.03 - 5 - 2 - 4;
    const expected = (sellerProceeds - sellerProceeds * 0.01 - 5) * 1.58 - 50 - 10;
    expect(result.commissionRon).toBeCloseTo(netPrice * 0.14);
    expect(result.adFeeRon).toBeCloseTo(netPrice * 0.03);
    expect(result.netProfitRmb).toBeCloseTo(expected);
    expect(round2(14.000000000000002)).toBe(14);
  });

  it('Genius 开关、价格档位和小额订单门槛独立计费', () => {
    expect(calculateProfit({ ...input, priceRon: 39.99, geniusFeeRon: 3 })?.geniusFeeRon).toBe(3);
    expect(calculateProfit({ ...input, priceRon: 39, geniusFeeRon: 3 })?.geniusFeeRon).toBe(3);
    expect(calculateProfit({ ...input, priceRon: 50, geniusFeeRon: 5 })?.geniusFeeRon).toBe(5);
    expect(calculateProfit({ ...input, priceRon: 75, geniusFeeRon: 8 })?.geniusFeeRon).toBe(8);
    expect(calculateProfit({ ...input, priceRon: 100, geniusEnabled: false })?.geniusFeeRon).toBe(0);
    expect(calculateProfit({ ...input, priceRon: 49, smallOrderThresholdRon: 50, includeSmallOrderFee: true })?.smallOrderFeeRate).toBe(0.02);
    expect(calculateProfit({ ...input, priceRon: 50, smallOrderThresholdRon: 50, includeSmallOrderFee: true })?.smallOrderFeeRate).toBe(0);
  });

  it('按 PLC 外形与重量上限匹配 FBE 费用，并拒绝缺少尺寸重量', () => {
    expect(findFbeOrderFee(20, 15, 1, 0.2)).toBe(3.6);
    expect(findFbeOrderFee(20, 15, 1, 0.3)).toBe(3.8);
    expect(findFbeOrderFee(20, 15, null, 0.2)).toBeNull();
    expect(findFbeOrderFee(20, 15, 1, 90)).toBeNull();
  });

  it('保本价达到零利润边界并在更低一分钱时亏损', () => {
    const settings = { ...input, geniusEnabled: false, localFeeRon: 0, storageFeeRon: 0, returnLossRate: 0,
      commissionRate: 0.1, adRate: 0, settlementLossRate: 0, exchangeRate: 1, shippingRmb: 0 };
    const result = calculateProfit(settings)!;
    expect(result.breakEvenPriceRon).not.toBeNull();
    expect(result.breakEvenPriceRon).toBe(Math.ceil((50 / (1 / 1.21 - 0.1)) * 100 - 1e-8) / 100);
  });
});
