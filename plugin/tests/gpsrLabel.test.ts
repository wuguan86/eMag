import { describe, expect, it } from 'vitest';
import { isValidEan13, isValidGpsrBarcode } from '../src/utils/gpsrBarcode';
import { gpsrLabelFileName, isValidManualUrl, resolveGpsrPageSize } from '../src/utils/gpsrLabel';

describe('GPSR 标签数据校验', () => {
  it.each([
    ['753758108612', 'pdf', '753758108612.pdf'],
    ['0590123412348', 'png', '0590123412348.png'],
    ['', 'pdf', 'gpsr-product-label.pdf'],
    ['', 'png', 'gpsr-product-label.png'],
  ] as const)('商品码 %s 导出为 %s 时使用文件名 %s', (barcode, format, expected) => {
    expect(gpsrLabelFileName(barcode, format)).toBe(expected);
  });
  it.each(['5901234123457', '0036000291452', '6291041500213', '1234567890128', '1000000000030'])('通过 GS1 模 10 的 EAN-13：%s', (code) => {
    expect(isValidEan13(code)).toBe(true);
  });

  it.each(['', '753758108612', '59012341234567', '59012341234a7', '5901234123458', '0590123412348', '2026121712345', ' 5901234123457', '５901234123457'])('判定非标准 EAN-13：%s', (code) => {
    expect(isValidEan13(code)).toBe(false);
  });

  it('内部追溯码可用 Code 128 或以文字印出', () => {
    expect(isValidGpsrBarcode('LOT-20261217')).toBe(true);
    expect(isValidGpsrBarcode('0012345')).toBe(true);
    expect(isValidGpsrBarcode('内部批次')).toBe(false);
    expect(isValidGpsrBarcode('')).toBe(false);
    expect(isValidGpsrBarcode('A'.repeat(49))).toBe(false);
  });

  it('仅接受说明书网页或 PDF 的 HTTP(S) 地址', () => {
    expect(isValidManualUrl('https://example.com/manual.pdf')).toBe(true);
    expect(isValidManualUrl('http://example.com/safety')).toBe(true);
    expect(isValidManualUrl('javascript:alert(1)')).toBe(false);
    expect(isValidManualUrl('file:///manual.pdf')).toBe(false);
    expect(isValidManualUrl('not a url')).toBe(false);
  });

  it('为预设尺寸和横向方向返回准确页面尺寸', () => {
    expect(resolveGpsrPageSize({ labelSize: '70x80', customWidth: 70, customHeight: 80, orientation: 0 }))
      .toEqual({ width: 70, height: 80, margin: 2 });
    expect(resolveGpsrPageSize({ labelSize: '70x80', customWidth: 70, customHeight: 80, orientation: 90 }))
      .toEqual({ width: 80, height: 70, margin: 2 });
    expect(resolveGpsrPageSize({ labelSize: 'custom', customWidth: 90, customHeight: 110, orientation: 0 }))
      .toEqual({ width: 90, height: 110, margin: 2 });
  });

  it('拒绝低于自定义尺寸下限的页面', () => {
    expect(() => resolveGpsrPageSize({ labelSize: 'custom', customWidth: 69, customHeight: 80, orientation: 0 }))
      .toThrow('70 × 80 mm');
  });
});
