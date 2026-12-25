import { describe, expect, it } from 'vitest';
import { calculateProfit, defaultProfitSettings } from '../src/utils/profit';
import type { ProfitInput } from '../src/types';

const validInput: ProfitInput = { ...defaultProfitSettings, priceRon: 100, procurementRmb: 50,
  fulfillmentMode: 'fbm', geniusEnabled: false, returnLossRate: 0, settlementLossRate: 0 };

describe('利润计算', () => {
  it('按不含税售价计提佣金，并扣除采购和头程成本', () => {
    const result = calculateProfit(validInput)!;
    expect(result.commissionRon).toBeCloseTo(100 / 1.21 * 0.16);
    expect(result.netProfitRmb).toBeCloseTo((100 / 1.21 - 100 / 1.21 * 0.16) * 1.58 - 50 - 12);
    expect(result.shippingRmb).toBe(12);
  });

  it('允许零采购并使用按重量运费', () => {
    const result = calculateProfit({ ...validInput, procurementRmb: 0, shippingMode: 'weight', weightKg: 2.5, ratePerKg: 8 })!;
    expect(result.shippingRmb).toBe(20);
    expect(result.netProfitRmb).toBeCloseTo((100 / 1.21 - 100 / 1.21 * 0.16) * 1.58 - 20);
  });

  it('按商品个数分摊计费总重对应的头程费用', () => {
    const result = calculateProfit({ ...validInput, shippingMode: 'weight', weightKg: 12, productCount: 12, ratePerKg: 40 })!;
    expect(result.shippingRmb).toBe(40);
  });

  it.each([
    { procurementRmb: null }, { priceRon: null }, { priceRon: 0 }, { procurementRmb: -1 },
    { priceRon: -1 }, { exchangeRate: 0 }, { vatRate: -0.1 }, { vatRate: 1.1 },
    { commissionRate: 1.1 }, { adRate: 1.1 }, { shippingRmb: -1 }, { procurementRmb: Number.NaN },
    { shippingMode: 'weight' as const, weightKg: 12, productCount: 0, ratePerKg: 40 },
    { shippingMode: 'weight' as const, weightKg: 12, productCount: 1.5, ratePerKg: 40 },
    { exchangeRate: Infinity }, { shippingMode: 'weight' as const, weightKg: null, ratePerKg: 1 },
    { shippingMode: 'weight' as const, weightKg: 1, ratePerKg: Infinity },
  ])('拒绝缺失或不合法输入 %j', (invalid) => {
    expect(calculateProfit({ ...validInput, ...invalid })).toBeNull();
  });
});
