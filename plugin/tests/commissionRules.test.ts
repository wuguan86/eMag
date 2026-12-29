import { describe, expect, it } from 'vitest';
import { matchCommission, marketVatRates } from '../src/config/commissionRules';

describe('工作簿类目参考佣金', () => {
  it('按 Category Leaf ID 优先匹配 LCD 显示器 10% 佣金', () => {
    expect(matchCommission(['完全不相关的面包屑'], 49)).toEqual({
      rate: 0.1, category: 'Monitoare LCD & LED', categoryId: 49,
    });
  });

  it('未取得 ID 时按最末级罗马尼亚语类目名匹配', () => {
    expect(matchCommission(['Electronice', 'Monitoare LCD & LED'])).toEqual({
      rate: 0.1, category: 'Monitoare LCD & LED', categoryId: 49,
    });
    expect(matchCommission(['Aparate electrocasnice mici & accesorii', 'Preparat cafea', 'Espressoare'])).toEqual({
      rate: 0.14, category: 'Espressoare', categoryId: 312,
    });
  });

  it('ID 未知时再尝试面包屑，均无命中时保留可编辑参考默认值', () => {
    expect(matchCommission(['Monitoare LCD & LED'], 999999).rate).toBe(0.1);
    expect(matchCommission(['Necunoscut'])).toEqual({ rate: 0.16, category: null, categoryId: null });
  });

  it('保留当前 RO、HU、BG VAT 参考值', () => {
    expect(marketVatRates).toEqual({ RO: 0.21, HU: 0.27, BG: 0.20 });
  });
});
