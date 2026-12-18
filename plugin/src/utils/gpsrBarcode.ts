import JsBarcode from 'jsbarcode';

export const gs1Ean13Warning = '非标准 GS1 EAN-13，仅作内部批次追溯用，不可直接用于平台条码刊登';

export function isValidEan13(code: string): boolean {
  if (code.length !== 13 || /[^0-9]/.test(code)) return false;
  // 从校验位左侧往左，依次以 3、1 交替加权，补到下一个 10 的倍数。
  const sum = [...code.slice(0, 12)].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === Number(code[12]);
}

export function isValidGpsrBarcode(value: string): boolean {
  // Code 128 保留可打印 ASCII 原值及前导零。太长或其他文字仍可作为标签上的追溯文本。
  return Boolean(value.trim()) && value.length <= 48 && !/[^ -~]/.test(value);
}

export function renderGpsrBarcode(svg: SVGSVGElement, value: string, height: number) {
  JsBarcode(svg, value, {
    format: 'CODE128', width: 1, height, displayValue: false,
    // 左右各保留十个模块的空白，供扫描器识别条码边界。
    margin: 0, marginLeft: 10, marginRight: 10,
  });
}
