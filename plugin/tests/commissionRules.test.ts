import { describe, expect, it } from 'vitest';
import { matchCommission, marketVatRates } from '../src/config/commissionRules';

describe('可配置类目费率', () => {
  it.each([
    [['Fashion', 'Încălțăminte bărbați', 'Ghete bărbați'], 0.17],
    [['Sport & Travel', 'Imbracaminte sport', 'Hanorace sport dama Columbia'], 0.17],
    [['Electronice', 'Telefoane mobile'], 0.10],
    [['Electronice', 'Laptopuri'], 0.12],
    [['Casa si gradina'], 0.14], [['Frumusețe și îngrijire'], 0.16],
    [['Necunoscut'], 0.16], [null, 0.16],
  ] as const)('识别面包屑 %j', (breadcrumbs, rate) => {
    expect(matchCommission(breadcrumbs).rate).toBe(rate);
  });
  it('使用约定的三站VAT参考值', () => {
    expect(marketVatRates).toEqual({ RO: 0.21, HU: 0.27, BG: 0.20 });
  });
  it.each([
    [['Electrocasnice', 'Espressoare DeLonghi'], 0.13, '小家电'],
    [['Electrocasnice', 'Mașini de spălat'], 0.10, '大家电'],
    [['Electronice', 'Accesorii telefoane mobile'], 0.18, '3C 配件'],
    [['Casă și grădină', 'Decorațiuni'], 0.14, '家居园艺'],
    [['Machiaj'], 0.16, '美妆个护'],
    [['Îngrijire animale de companie'], 0.16, '宠物用品'],
    [['Sport & Travel', 'Corturi camping'], 0.15, '户外运动装备'],
  ] as const)('使用具体类目 %j 的参考费率', (breadcrumbs, rate, category) => {
    expect(matchCommission(breadcrumbs)).toEqual({ rate, category });
  });
});
