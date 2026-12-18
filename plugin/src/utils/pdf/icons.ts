import type { jsPDF } from 'jspdf';
import type { ComplianceIcon } from '../../types';
import { iconData } from './iconData';

export interface LabelIcon { id: ComplianceIcon; x: number; y: number; width: number; height: number; monochrome?: boolean }
type VectorPath = { d: string; operations: readonly { op: string; c: readonly number[] }[]; fill: string; stroke: string; strokeWidth: number; evenOdd: boolean };

function resolveFill(path: VectorPath, icon: LabelIcon) {
  return icon.monochrome && path.fill !== 'none' ? '#000000' : path.fill;
}

export function iconDimensions(id: ComplianceIcon) {
  const data = iconData[id];
  // PAP20 的数字与材料缩写需实际可辨识，独立设为 8mm；旧四标志保持原尺寸与比例。
  const height = id === 'age' ? 10 : id === 'pap20' ? 8 : id === 'weee' ? 7 : id === 'ce' ? 5 : 6;
  return { height, width: data.width / data.height * height };
}

export function gpsrIconDimensions(id: ComplianceIcon) {
  const data = iconData[id];
  const height = id === 'age' || id === 'ce' ? 8 : id === 'weee' ? 7 : 6;
  return { height, width: data.width / data.height * height };
}

export function drawIcon(doc: jsPDF, icon: LabelIcon) {
  const data = iconData[icon.id];
  const scale = icon.width / data.width;
  for (const path of data.paths as readonly VectorPath[]) {
    const fill = resolveFill(path, icon);
    if (fill !== 'none') doc.setFillColor(fill);
    doc.setDrawColor('#000000');
    doc.setLineWidth(path.strokeWidth * scale);
    doc.path(path.operations.map((operation) => ({ op: operation.op, c: operation.c.map((value, index) => value * scale + (index % 2 ? icon.y : icon.x)) })));
    if (path.fill !== 'none' && path.stroke !== 'none') doc.fillStroke();
    else if (path.fill !== 'none') { if (path.evenOdd) doc.fillEvenOdd(); else doc.fill(); }
    else doc.stroke();
  }
}

export function iconSvg(icon: LabelIcon) {
  const data = iconData[icon.id];
  const paths = (data.paths as readonly VectorPath[]).map((path) => `<path d="${path.d}" fill="${resolveFill(path, icon)}" stroke="${path.stroke}" stroke-width="${path.strokeWidth}" fill-rule="${path.evenOdd ? 'evenodd' : 'nonzero'}"/>`).join('');
  return `<svg x="${icon.x}" y="${icon.y}" width="${icon.width}" height="${icon.height}" viewBox="0 0 ${data.width} ${data.height}">${paths}</svg>`;
}

export function drawCanvasIcon(context: CanvasRenderingContext2D, icon: LabelIcon) {
  const data = iconData[icon.id];
  context.save();
  context.translate(icon.x, icon.y);
  context.scale(icon.width / data.width, icon.height / data.height);
  for (const path of data.paths as readonly VectorPath[]) {
    const shape = new Path2D(path.d);
    const fill = resolveFill(path, icon);
    if (fill !== 'none') {
      context.fillStyle = fill;
      context.fill(shape, path.evenOdd ? 'evenodd' : 'nonzero');
    }
    if (path.stroke !== 'none' && path.strokeWidth > 0) {
      context.strokeStyle = icon.monochrome ? '#000' : path.stroke;
      context.lineWidth = path.strokeWidth;
      context.stroke(shape);
    }
  }
  context.restore();
}
