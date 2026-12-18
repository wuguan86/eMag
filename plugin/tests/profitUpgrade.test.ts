import { describe, expect, it } from 'vitest';
import { calculateProfit, defaultProfitSettings } from '../src/utils/profit';

describe('含当地费用与结汇损耗的真实回款', () => {
  const input = { ...defaultProfitSettings, priceRon: 100, procurementRmb: 50,
    fulfillmentMode: 'fbe' as const, localFeeRon: 15, settlementLossRate: 0.015,
    smallOrderThresholdRon: 250, includeSmallOrderFee: true };

  it('逐项扣含税VAT、佣金和小额费、当地费用，再扣结汇损耗', () => {
    const result = calculateProfit(input)!;
    const vat = 100 - 100 / 1.21;
    const netRemittance = (100 - vat - 18 - 15) * 1.58 * 0.985;
    expect(result.vatRon).toBeCloseTo(vat);
    expect(result.commissionRon).toBeCloseTo(18);
    expect(result.smallOrderFeeRate).toBe(0.02);
    expect(result.localFeeRon).toBe(15);
    expect(result.netRemittanceRmb).toBeCloseTo(netRemittance);
    expect(result.netProfitRmb).toBeCloseTo(netRemittance - 62);
    expect(result.marginPercent).toBeCloseTo((netRemittance - 62) / 158 * 100);
  });

  it.each([249.99, 250, 250.01])('小额费只在售价严格低于门槛时生效：%s', (priceRon) => {
    expect(calculateProfit({ ...input, priceRon })?.smallOrderFeeRate).toBe(priceRon < 250 ? 0.02 : 0);
  });

  it('未勾选时不收小额费，FBM可使用其编辑后的当地费用', () => {
    const result = calculateProfit({ ...input, fulfillmentMode: 'fbm', localFeeRon: 0, includeSmallOrderFee: false });
    expect(result?.smallOrderFeeRate).toBe(0);
    expect(result?.localFeeRon).toBe(0);
  });

  it('按含税销售额计提退货损耗，仅在 FBM 扣清关费，并保留重量运费及小额费', () => {
    const settings = { ...input, fulfillmentMode: 'fbm' as const, localFeeRon: 8, fbmClearanceFeeRon: 25,
      returnLossRate: 0.05, shippingMode: 'weight' as const, weightKg: 2, ratePerKg: 9 };
    const fbm = calculateProfit(settings)!;
    const fbe = calculateProfit({ ...settings, fulfillmentMode: 'fbe' })!;
    const net = (100 / 1.21 - 18 - 8 - 25) * 1.58 * 0.985 - 50 - 18 - 7.9;
    expect(fbm.shippingRmb).toBe(18);
    expect(fbm.smallOrderFeeRate).toBe(0.02);
    expect(fbm.clearanceFeeRon).toBe(25);
    expect(fbm.returnLossRmb).toBeCloseTo(7.9);
    expect(fbm.netProfitRmb).toBeCloseTo(net);
    expect(fbm.netProfitRon).toBeCloseTo(net / 1.58);
    expect(fbm.roiPercent).toBeCloseTo(net / (68 + 33 * 1.58) * 100);
    expect(fbm.grossMarginPercent).toBeCloseTo((100 / 1.21 * 1.58 - 68) / (100 / 1.21 * 1.58) * 100);
    expect(fbe.clearanceFeeRon).toBe(0);
    expect(fbe.netProfitRmb - fbm.netProfitRmb).toBeCloseTo(25 * 1.58 * 0.985);
  });

  it.each([[80, 186.05], [109, 250], [110, 250], [120, 266.67], [107.5, 250]] as const)(
    '采购成本 %s 时，按分查找门槛两侧最低的盈亏平衡售价 %s',
    (procurementRmb, expected) => {
      const settings = { ...input, exchangeRate: 1, vatRate: 0, commissionRate: 0.5, settlementLossRate: 0,
        shippingRmb: 0, localFeeRon: 0, returnLossRate: 0.05, procurementRmb };
      expect(calculateProfit(settings)?.breakEvenPriceRon).toBe(expected);
      expect(calculateProfit({ ...settings, priceRon: expected })!.netProfitRmb).toBeGreaterThanOrEqual(-1e-10);
      expect(calculateProfit({ ...settings, priceRon: expected - 0.01 })!.netProfitRmb).toBeLessThan(0);
    });

  it('没有可行的正售价或投入为零时，分别将平衡价或 ROI 留空', () => {
    expect(calculateProfit({ ...input, returnLossRate: 1 })?.breakEvenPriceRon).toBeNull();
    expect(calculateProfit({ ...input, localFeeRon: 0, procurementRmb: 0, shippingRmb: 0 })?.roiPercent).toBeNull();
  });

  it.each([{ localFeeRon: -1 }, { settlementLossRate: 1.1 }, { settlementLossRate: -0.01 },
    { smallOrderThresholdRon: 0 }, { localFeeRon: Infinity }, { settlementLossRate: NaN }, { commissionRate: 0.99 },
    { returnLossRate: -0.01 }, { returnLossRate: 1.001 }, { returnLossRate: NaN }, { fbmClearanceFeeRon: -1 }])('拒绝非法费用组合 %j', (patch) => {
    expect(calculateProfit({ ...input, ...patch })).toBeNull();
  });
});
