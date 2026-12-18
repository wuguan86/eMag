import QRCode from 'qrcode';
import { isValidGpsrBarcode, renderGpsrBarcode } from '../gpsrBarcode';

export interface CodeGraphic {
  x: number;
  y: number;
  moduleWidth: number;
  moduleHeight: number;
  runs: { column: number; row: number; length: number }[];
}

const barQuietZone = 10;
const qrQuietZone = 4;

export function createLabelBarcode(value: string, center: number, y: number, availableWidth: number, height: number) {
  if (!isValidGpsrBarcode(value)) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  renderGpsrBarcode(svg, value, 32);
  const modules = Number.parseFloat(svg.getAttribute('width') ?? '');
  const moduleWidth = Math.min(0.45, availableWidth / modules);
  // 保留安静区与至少约 3 个 300 DPI 打印点的模块宽度，放不下时输出追溯码文字。
  if (!Number.isFinite(moduleWidth) || moduleWidth < 0.254) return null;
  const runs = [...svg.querySelectorAll('g rect')].map((bar) => ({
    column: barQuietZone + Number(bar.getAttribute('x')), row: 0, length: Number(bar.getAttribute('width')),
  }));
  return { value, x: center - modules * moduleWidth / 2, y, moduleWidth, moduleHeight: height, runs };
}

export function createLabelQrCode(value: string, center: number, y: number, size: number) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const moduleSize = size / (modules.size + 2 * qrQuietZone);
  const runs: CodeGraphic['runs'] = [];
  for (let row = 0; row < modules.size; row++) {
    let column = 0;
    while (column < modules.size) {
      const start = column;
      while (column < modules.size && modules.get(row, column)) column++;
      if (column > start) runs.push({ row: row + qrQuietZone, column: start + qrQuietZone, length: column - start });
      else column++;
    }
  }
  return { x: center - size / 2, y, size, moduleWidth: moduleSize, moduleHeight: moduleSize, runs };
}

export function codeRectangles(graphic: CodeGraphic) {
  return graphic.runs.map(({ column, row, length }) => ({
    x: graphic.x + column * graphic.moduleWidth, y: graphic.y + row * graphic.moduleHeight,
    width: length * graphic.moduleWidth, height: graphic.moduleHeight,
  }));
}

export function codeSvg(graphic: CodeGraphic) {
  const path = graphic.runs.map(({ column, row, length }) => `M${column} ${row}h${length}v1h-${length}z`).join('');
  return `<path fill="#000" shape-rendering="crispEdges" transform="translate(${graphic.x} ${graphic.y}) scale(${graphic.moduleWidth} ${graphic.moduleHeight})" d="${path}"/>`;
}
