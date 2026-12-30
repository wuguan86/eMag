import { describe, expect, it } from 'vitest';
import { estimateStorageFeeRon, findFbeOrderFee, findFbeOrderMatch, volumeM3FromDimensions } from '../src/config/fbeRates';
import { calculateProfit, defaultProfitSettings, findMaximumProcurementRmb, round2 } from '../src/utils/profit';

const input = { ...defaultProfitSettings, priceRon: 100, procurementRmb: 50, shippingRmb: 10,
  fulfillmentMode: 'fbe' as const, localFeeRon: 5, storageFeeRon: 2, geniusEnabled: true,
  geniusFeeRon: 4, returnLossRate: 0.05, settlementLossRate: 0.01 };

describe('利润计算新口径', () => {
  it('使用选定站点币种计算收入，并按目标含税净利率反推最高采购价', () => {
    const settings = { ...input, currency: 'HUF' as const, market: 'HU' as const, priceRon: 30000,
      exchangeRate: 0.025, procurementRmb: 100, shippingRmb: 20, localFeeRon: 500, geniusEnabled: false };
    const maximum = findMaximumProcurementRmb(settings, 0.2);
    expect(maximum).not.toBeNull();
    expect(calculateProfit({ ...settings, procurementRmb: maximum! })!.marginPercent).toBeGreaterThanOrEqual(20);
    expect(calculateProfit({ ...settings, procurementRmb: maximum! + 0.01 })!.marginPercent).toBeLessThan(20);
  });

  it('兼容旧版 RON 设置，并区分 BG 默认币种与明确标注的历史 BGN', () => {
    expect(calculateProfit(input)?.currency).toBe('RON');
    expect(calculateProfit({ ...input, market: 'BG' })?.currency).toBe('EUR');
    expect(calculateProfit({ ...input, market: 'BG', currency: 'EUR' })?.currency).toBe('EUR');
  });
  it('佣金和广告按不含税售价计提，按指定顺序计算回款和净利润', () => {
    const result = calculateProfit({ ...input, commissionRate: 0.14, adRate: 0.03 })!;
    const netPrice = 100 / 1.21;
    const sellerProceeds = netPrice - netPrice * 0.14 - netPrice * 0.03 - 5 - 2 - 4;
    const expected = (sellerProceeds - sellerProceeds * 0.01 - 5) * 1.58 - 50 - 10;
    expect(result.commissionRon).toBeCloseTo(netPrice * 0.14);
    expect(result.adFeeRon).toBeCloseTo(netPrice * 0.03);
    expect(result.netProfitRmb).toBeCloseTo(expected);
    expect(round2(14.000000000000002)).toBe(14);
  });

  it('Genius 开关和价格档位独立计费', () => {
    expect(calculateProfit({ ...input, priceRon: 39.99, geniusFeeRon: 3 })?.geniusFeeRon).toBe(3);
    expect(calculateProfit({ ...input, priceRon: 39, geniusFeeRon: 3 })?.geniusFeeRon).toBe(3);
    expect(calculateProfit({ ...input, priceRon: 50, geniusFeeRon: 5 })?.geniusFeeRon).toBe(5);
    expect(calculateProfit({ ...input, priceRon: 75, geniusFeeRon: 8 })?.geniusFeeRon).toBe(8);
    expect(calculateProfit({ ...input, priceRon: 100, geniusEnabled: false })?.geniusFeeRon).toBe(0);
  });

  it('按 PLC 外形与重量上限匹配 FBE 费用，并拒绝缺少尺寸重量', () => {
    expect(findFbeOrderFee(20, 15, 1, 0.1)).toBe(3.4);
    expect(findFbeOrderFee(20, 15, 1, 0.101)).toBe(3.6);
    expect(findFbeOrderFee(20, 15, 1, 0.3)).toBe(3.8);
    expect(findFbeOrderFee(20, 15, null, 0.2)).toBeNull();
    expect(findFbeOrderMatch(20, 15, 1, 90)).toMatchObject({ plc: 'PLC-9', weightBandG: 90000 });
    expect(findFbeOrderFee(20, 15, 1, 101)).toBeNull();
  });

  it('按排序后的尺寸与周长选 PLC 档并向上取整重量费率', () => {
    expect(findFbeOrderMatch(45, 34, 26, 0.25)).toMatchObject({ plc: 'PLC-5', weightBandG: 250, orderFeeRon: 5.5, removalFeeRon: 2.5, disposalFeeRon: 2.5 });
    expect(findFbeOrderMatch(45, 34, 26, 0.251)?.orderFeeRon).toBe(5.7);
    expect(findFbeOrderMatch(45.1, 34, 26, 0.25)).toMatchObject({ plc: 'PLC-6', weightBandG: 1000, orderFeeRon: 7 });
  });

  it('尺寸和重量跨档时选择同时满足条件且费用最低的 PLC', () => {
    expect(findFbeOrderMatch(40, 20, 12, 20)).toMatchObject({
      plc: 'PLC-6', weightBandG: 20000, orderFeeRon: 16.8,
    });
  });

  it('按月份、库龄阶梯和体积估算仓储费', () => {
    const volumeM3 = volumeM3FromDimensions(10, 10, 10);
    expect(volumeM3).toBe(0.001);
    expect(estimateStorageFeeRon(volumeM3, 15, 4)).toBe(0);
    expect(estimateStorageFeeRon(volumeM3, 45, 4)).toBe(0.02);
    expect(estimateStorageFeeRon(volumeM3, 45, 10)).toBe(0.03);
    expect(estimateStorageFeeRon(null, 45, 4)).toBeNull();
  });

  it('盈亏平衡价与净利润使用相同扣费口径并严格回到零', () => {
    const settings = { ...input, geniusEnabled: false, localFeeRon: 0, storageFeeRon: 0, returnLossRate: 0,
      commissionRate: 0.1, adRate: 0, settlementLossRate: 0, exchangeRate: 1, shippingRmb: 0 };
    const result = calculateProfit(settings)!;
    expect(result.breakEvenPriceRon).not.toBeNull();
    const breakEvenResult = calculateProfit({ ...settings, priceRon: result.breakEvenPriceRon })!;
    expect(breakEvenResult.netProfitRon).toBe(0);
  });

  it.each([
    [200, 10, 5.8, 214.61297192509267],
    [200, 200, 16.8, 406.6428497869862],
  ])('示例参数的盈亏平衡价精确解正确（采购 %s，头程 %s，FBE %s）', (procurementRmb, shippingRmb, fbeFee, expected) => {
    const settings = { ...defaultProfitSettings, priceRon: 300, procurementRmb, shippingRmb,
      localFeeRon: fbeFee, commissionRate: 0.1, adRate: 0, geniusEnabled: true, geniusFeeRon: 8,
      settlementLossRate: 0.015, returnLossRate: 0.05, exchangeRate: 1.58 };
    const result = calculateProfit(settings)!;
    expect(result.breakEvenPriceRon).toBeCloseTo(expected, 10);
    expect(calculateProfit({ ...settings, priceRon: result.breakEvenPriceRon })!.netProfitRon).toBe(0);
  });
});
