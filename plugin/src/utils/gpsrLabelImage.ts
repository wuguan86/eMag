import type { GpsrLabelData } from '../types';
import { gpsrLabelFileName } from './gpsrLabel';
import { downloadBlob } from './imageDownload';
import { createGpsrLabelLayout, MM_PER_PT, type GpsrLabelLayout } from './pdf/gpsrLabel';
import { previewFontFamilies } from './pdf/fonts';
import { codeRectangles } from './pdf/gpsrLabelCodes';
import { drawCanvasIcon } from './pdf/icons';
import { registerPreviewFonts } from './pdf/previewFonts';

const PRINT_DPI = 600;
const MIN_PRINT_DPI = 300;
const MAX_IMAGE_PIXELS = 64_000_000;

function drawLabel(context: CanvasRenderingContext2D, layout: GpsrLabelLayout, scaleX: number, scaleY: number) {
  context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, layout.width, layout.height);
  context.strokeStyle = '#111';
  context.lineWidth = 0.3;
  context.strokeRect(layout.frame.x, layout.frame.y, layout.frame.width, layout.frame.height);
  context.beginPath();
  for (const { x1, y1, x2, y2 } of layout.rules) {
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
  }
  context.stroke();
  context.strokeStyle = '#000';
  context.fillStyle = '#000';
  context.lineWidth = 0.6;
  const logo = layout.euRepLogo;
  context.strokeRect(logo.x, logo.y, logo.width, logo.height);
  context.beginPath();
  context.moveTo(logo.dividerX, logo.y);
  context.lineTo(logo.dividerX, logo.y + logo.height);
  context.stroke();

  for (const line of layout.lines) {
    let x = line.x;
    for (const run of line.runs) {
      context.font = `${line.fontSize * MM_PER_PT}px ${previewFontFamilies[run.font]}`;
      context.fontKerning = 'none';
      const measured = context.measureText(run.text).width;
      if (measured > 0 && run.width > 0) {
        context.save();
        context.translate(x, line.y);
        // 对齐 PDF 的字宽和起点，保持三种输出的换行及位置一致。
        context.scale(run.width / measured, 1);
        if (line.strokeWidth) {
          context.lineWidth = line.strokeWidth;
          context.strokeText(run.text, 0, 0);
        }
        context.fillText(run.text, 0, 0);
        context.restore();
      }
      x += run.width;
    }
  }
  for (const icon of layout.icons) drawCanvasIcon(context, icon);

  // 模块边缘吸附到实际像素，避免条码与二维码出现灰色插值边缘。
  context.resetTransform();
  for (const code of [layout.barcode, layout.qrCode]) {
    if (!code) continue;
    for (const { x, y, width, height } of codeRectangles(code)) {
      const left = Math.round(x * scaleX);
      const top = Math.round(y * scaleY);
      context.fillRect(left, top, Math.round((x + width) * scaleX) - left, Math.round((y + height) * scaleY) - top);
    }
  }
}

function withPrintDensity(png: Blob, dpi: number) {
  // Canvas 的 PNG 默认没有打印密度。在 IHDR 后写入 pHYs，保留毫米打印尺寸。
  const density = new Uint8Array(21);
  const data = new DataView(density.buffer);
  data.setUint32(0, 9);
  density.set([112, 72, 89, 115], 4);
  const pixelsPerMeter = Math.round(dpi / 0.0254);
  data.setUint32(8, pixelsPerMeter);
  data.setUint32(12, pixelsPerMeter);
  density[16] = 1;
  let crc = 0xffffffff;
  for (const byte of density.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  data.setUint32(17, crc ^ 0xffffffff);
  const afterHeader = 33;
  return new Blob([png.slice(0, afterHeader), density, png.slice(afterHeader)], { type: 'image/png' });
}

export async function createGpsrLabelPng(data: GpsrLabelData): Promise<Blob> {
  const layout = await createGpsrLabelLayout(data);
  if (!layout.valid) throw new Error(layout.errors.join('\n'));
  const dimensionsAt = (dpi: number) => [Math.round(layout.width * dpi / 25.4), Math.round(layout.height * dpi / 25.4)] as const;
  const [highWidth, highHeight] = dimensionsAt(PRINT_DPI);
  const dpi = highWidth * highHeight <= MAX_IMAGE_PIXELS && Math.max(highWidth, highHeight) <= 32767 ? PRINT_DPI : MIN_PRINT_DPI;
  const [width, height] = dimensionsAt(dpi);
  if (width * height > MAX_IMAGE_PIXELS || Math.max(width, height) > 32767) throw new Error('图片尺寸过大，请选择较小的标签尺寸。');

  await registerPreviewFonts(layout.assets);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('无法创建标签图片画布。');
  drawLabel(context, layout, width / layout.width, height / layout.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(withPrintDensity(blob, dpi)) : reject(new Error('PNG 图片生成失败，请重试。')), 'image/png');
  });
}

export async function exportGpsrLabelImage(data: GpsrLabelData) {
  const image = await createGpsrLabelPng(data);
  downloadBlob(image, gpsrLabelFileName(data.draft.ean13, 'png'), 'png');
}
