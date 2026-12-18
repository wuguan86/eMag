import { describe, expect, it } from 'vitest';
import { formatVoucherSummary, parseVoucherLabel, resolveVoucherPriceRon } from '../src/utils/voucher';

describe('Voucher 折后价', () => {
  it.each([
    ['Voucher -15% Extra', 159.99, 135.99],
    ['Voucher -15% Extra', 1692.96, 1439.02],
    ['Cupon 12,5% reducere', 100, 87.5],
    ['Voucher -25 lei la comenzi de minimum 150 lei', 150, 125],
    ['50 RON reducere la comenzi de minim 200 RON', 200, 150],
    ['Voucher -15% la comenzi de peste 100 RON', 100, null],
    ['Voucher -15% la comenzi de peste 100 RON', 110, 93.5],
    ['Voucher -25 lei la comenzi de minimum 150 lei', 149.99, null],
    ['Voucher până la -20%', 100, null],
    ['Voucher -10–20%', 100, null],
    ['Voucher -25 lei', 25, null],
    ['Voucher -100% Extra', 100, null],
    ['Voucher -20% la comenzi de minimum 50 EUR', 100, null],
  ] as const)('按标签 %s 和售价 %s 评估券后价', (label, price, expected) => {
    const voucher = parseVoucherLabel(label);
    expect(voucher?.label).toBe(label);
    expect(resolveVoucherPriceRon(price, voucher)).toBe(expected);
  });

  it('直接读取 Lei cu voucher 金额，优先于按比例推算且无需原价', () => {
    const voucher = parseVoucherLabel('1.439,02 Lei cu voucher');
    expect(voucher).toMatchObject({ discountedPriceRon: 1439.02, discount: null });
    expect(resolveVoucherPriceRon(1692.96, voucher)).toBe(1439.02);
    expect(resolveVoucherPriceRon(null, voucher)).toBe(1439.02);
    expect(resolveVoucherPriceRon(1692.96, {
      ...voucher!, discount: { kind: 'percent', amount: 10 },
    })).toBe(1439.02);
  });

  it('拒绝非优惠券折扣和无效原价', () => {
    expect(parseVoucherLabel('Economisești 15%')).toBeNull();
    const voucher = parseVoucherLabel('Voucher -15% Extra');
    for (const invalid of [null, NaN, Infinity, -10, 0]) expect(resolveVoucherPriceRon(invalid, voucher)).toBeNull();
  });

  it.each([
    ['Voucher -15% Extra 1.439,02 Lei cu voucherXMAS Deals Cumpara de peste 100 Lei din campanie Salveaza voucher', '促销券 -15% · 满 100 RON 可用'],
    ['Voucher -15% Extra', '促销券 -15%'],
    ['Voucher -25 lei la comenzi de minimum 150 lei', '促销券 -25 RON · 满 150 RON 可用'],
    ['1.439,02 Lei cu voucher', '存在促销券'],
  ])('以中文概括优惠 %s', (label, expected) => {
    expect(formatVoucherSummary(parseVoucherLabel(label)!)).toBe(expected);
  });
});
