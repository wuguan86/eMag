import { describe, expect, it } from 'vitest';
import { matchCommission } from '../src/config/commissionRules';
import { marketVatRates } from '../src/utils/emagMarket';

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

  it('更新罗马尼亚站费率，同时兼容旧商品页上的类目名称', () => {
    expect(matchCommission(null, 1407)).toEqual({
      rate: 0.18, category: 'Bijuterii barbati', categoryId: 1407,
    });
    expect(matchCommission(['Rucsacuri sport casual'])).toEqual({
      rate: 0.18, category: 'Rucsacuri', categoryId: 1680,
    });
  });

  it('新增类目与旧的上级名称相同时使用新表的类目佣金', () => {
    expect(matchCommission(['Piese si componente telefoane'])).toEqual({
      rate: 0.23, category: 'Piese si componente telefoane', categoryId: 3373,
    });
  });

  it('新表未收录的类目不再采用旧费率', () => {
    expect(matchCommission(['Faxuri'], 23)).toEqual({ rate: 0.16, category: null, categoryId: null });
  });

  it('保留当前 RO、HU、BG VAT 参考值', () => {
    expect(marketVatRates).toEqual({ RO: 0.21, HU: 0.27, BG: 0.20 });
  });
});
