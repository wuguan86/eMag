import { jsPDF } from 'jspdf';
import type { GpsrLabelData } from '../../types';
import { gpsrComplianceOptions, gpsrLabelFileName, gpsrLabelLanguages, hasCjkCharacters, isValidManualUrl,
  plasticBagWarning, resolveGpsrPageSize, selectedLabelMaterial } from '../gpsrLabel';
import { installFonts, previewFontFamilies } from './fonts';
import { codeRectangles, codeSvg, createLabelBarcode, createLabelQrCode } from './gpsrLabelCodes';
import { drawIcon, gpsrIconDimensions, iconSvg, type LabelIcon } from './icons';
import { drawTextLine, escapeXml, wrapText, type FontAssets, type TextLine } from './text';

export interface GpsrLabelLayout {
  width: number;
  height: number;
  margin: number;
  valid: boolean;
  errors: string[];
  lines: TextLine[];
  icons: LabelIcon[];
  frame: { x: number; y: number; width: number; height: number };
  rules: { x1: number; y1: number; x2: number; y2: number }[];
  euRepLogo: { x: number; y: number; width: number; height: number; dividerX: number };
  bottomColumns: { leftX: number; leftWidth: number; dividerX: number; rightX: number; rightWidth: number; top: number; bottom: number };
  barcode: ReturnType<typeof createLabelBarcode>;
  qrCode: ReturnType<typeof createLabelQrCode> | null;
  assets: FontAssets;
}

export const MM_PER_PT = 25.4 / 72;
const COMPACT_LINE_HEIGHT = 1.15;
const SECTION_VERTICAL_PADDING = 1.2;
const MIN_SECTION_VERTICAL_PADDING = 0.5;
const ICON_ROW_HEIGHT = 9;
const BARCODE_HEIGHT = 9;
const QR_SIZE = 22;
const REP_LOGO_WIDTH = 23.5;
const REP_LOGO_HEIGHT = 7.25;
const REP_LOGO_FONT_SIZE = 14.5;
const REP_LOGO_STROKE_WIDTH = 0.25;

function lineHeight(fontSize: number) {
  return fontSize * MM_PER_PT * COMPACT_LINE_HEIGHT;
}

function validateData(data: GpsrLabelData, errors: string[]) {
  const { draft, euRep, manufacturer } = data;
  for (const language of ['zh', 'ro', 'bg', 'hu'] as const) {
    if (!draft.productName[language].trim()) errors.push(`请填写${language.toUpperCase()} 产品名称。`);
  }
  if (!draft.model.trim()) errors.push('请填写型号。');
  if (!draft.material) errors.push('请选择产品材质。');
  if (draft.material === 'custom' && gpsrLabelLanguages.some((language) => !draft.customMaterial?.[language].trim())) {
    errors.push('请填写自定义材质的 RO、BG 和 HU 三语名称。');
  }
  if (!draft.ean13.trim()) errors.push('请填写 EAN / UPC 商品码或内部批次码。');
  for (const [label, company] of [['欧盟责任人', euRep], ['制造商', manufacturer]] as const) {
    for (const key of ['name', 'address', 'email'] as const) {
      if (!company[key].trim()) errors.push(`请填写${label}${key === 'name' ? '公司名称' : key === 'address' ? '地址' : '邮箱'}。`);
      if (hasCjkCharacters(company[key])) errors.push(`${label}信息必须使用英文或拼音。`);
    }
  }
  if (!draft.manualUrl.trim()) errors.push('请填写说明书或安全声明地址。');
  else if (!isValidManualUrl(draft.manualUrl)) errors.push('说明书地址必须是有效的 HTTP(S) URL。');
}

function addCenteredText(doc: jsPDF, lines: TextLine[], value: string, region: string, centerX: number, y: number, size: number, assets: FontAssets, strokeWidth = 0) {
  const wrapped = wrapText(doc, value, 100, size, assets);
  for (const runs of wrapped) {
    const lineWidth = runs.reduce((sum, run) => sum + run.width, 0);
    lines.push({ runs, text: runs.map((run) => run.text).join(''), x: centerX - lineWidth / 2, y, fontSize: size, region, strokeWidth });
    y += lineHeight(size);
  }
}

function createTextSection(doc: jsPDF, assets: FontAssets, region: string, x: number, width: number, entries: [string, number][], options: { referenceHeight: number; minimumHeight?: number; strokeWidth?: number }) {
  const lines: TextLine[] = [];
  let contentHeight = 0;
  for (const [value, fontSize] of entries) {
    for (const runs of wrapText(doc, value, width, fontSize, assets)) {
      const y = contentHeight + fontSize * MM_PER_PT;
      lines.push({ runs, text: runs.map((run) => run.text).join(''), x, y, fontSize, region, strokeWidth: options.strokeWidth });
      contentHeight += lineHeight(fontSize);
    }
  }
  return {
    lines, contentHeight, referenceHeight: options.referenceHeight,
    minimumHeight: Math.max(options.minimumHeight ?? 0, contentHeight),
  };
}

function layoutTextSections(sections: ReturnType<typeof createTextSection>[], top: number, bottom: number) {
  const availableHeight = bottom - top;
  const contentHeight = sections.reduce((sum, section) => sum + section.minimumHeight, 0);
  // 小尺寸或长文案优先缩减留白，保留必要的上下边距。
  const padding = Math.max(MIN_SECTION_VERTICAL_PADDING, Math.min(SECTION_VERTICAL_PADDING, (availableHeight - contentHeight) / sections.length));
  const minimumHeight = contentHeight + padding * sections.length;
  const referenceHeight = sections.reduce((sum, section) => sum + section.referenceHeight, 0);
  // 优先保证内容换行所需的高度，再按参考图的栏高分配剩余空间。
  const deficits = sections.map((section) => Math.max(0, section.referenceHeight / referenceHeight * availableHeight - section.minimumHeight - padding));
  const totalDeficit = deficits.reduce((sum, deficit) => sum + deficit, 0);
  const scale = totalDeficit > 0 ? Math.max(0, availableHeight - minimumHeight) / totalDeficit : 0;
  let sectionTop = top;
  const ends = sections.map((section, index) => {
    const sectionHeight = section.minimumHeight + padding + deficits[index] * scale;
    const gaps = section.lines.length - 1;
    const lineGap = gaps > 0 ? Math.min(0.55, (sectionHeight - section.contentHeight - padding) / gaps) : 0;
    const textTop = sectionTop + (sectionHeight - section.contentHeight - lineGap * gaps) / 2;
    section.lines.forEach((line, lineIndex) => { line.y += textTop + lineGap * lineIndex; });
    sectionTop += sectionHeight;
    return sectionTop;
  });
  const fits = minimumHeight <= availableHeight + 0.001;
  if (fits) ends[ends.length - 1] = bottom;
  return { ends, fits };
}

export async function createGpsrLabelLayout(data: GpsrLabelData): Promise<GpsrLabelLayout> {
  const { width, height, margin } = resolveGpsrPageSize(data.draft);
  const doc = new jsPDF({ unit: 'mm', format: [width, height], orientation: width > height ? 'landscape' : 'portrait', compress: true, putOnlyUsedFonts: true });
  const assets = await installFonts(doc);
  const errors: string[] = [];
  validateData(data, errors);
  const lines: TextLine[] = [];
  const contentWidth = width - margin * 2;
  const frame = { x: margin, y: margin, width: contentWidth, height: height - margin * 2 };
  const rules: GpsrLabelLayout['rules'] = [];
  const sectionX = frame.x + 1.5;
  const sectionWidth = frame.width - 3;
  const addRule = (ruleY: number) => rules.push({ x1: frame.x, y1: ruleY, x2: frame.x + frame.width, y2: ruleY });
  const productName = gpsrLabelLanguages.map((language) => data.draft.productName[language]).join('/');
  const material = selectedLabelMaterial(data.draft);
  const iconIds = gpsrComplianceOptions.flatMap(({ id }) => id !== 'choking' && data.draft.icons.includes(id) ? [id] : []);
  const iconRow = iconIds.length ? ICON_ROW_HEIGHT : 0;
  const hasQrCode = Boolean(data.draft.manualUrl.trim() && isValidManualUrl(data.draft.manualUrl));
  const codeColumnWidth = sectionWidth - (hasQrCode ? QR_SIZE + 1 : 0);
  const barcode = createLabelBarcode(data.draft.ean13, sectionX + codeColumnWidth / 2, iconRow + 1, codeColumnWidth - 1, BARCODE_HEIGHT);
  const bottomHeight = Math.max(iconRow + (barcode ? BARCODE_HEIGHT + 4 : 0), hasQrCode ? QR_SIZE + 3 : 0);
  const bottomSectionTop = frame.y + frame.height - bottomHeight;
  const leftWidth = barcode || iconIds.length ? codeColumnWidth : 0;
  const codeCenter = sectionX + leftWidth / 2;
  const qrCenter = sectionX + leftWidth + (sectionWidth - leftWidth) / 2;
  const repTextX = sectionX + REP_LOGO_WIDTH + 1;
  const productEntries: [string, number][] = [
    [`Product Name: ${productName}`, 5.8],
    [`Product Material: ${gpsrLabelLanguages.map((language) => material?.[language].trim()).filter(Boolean).join('/')}`, 5.6],
    [`${data.separateBatch ? 'Model' : 'Batch Number'}: ${data.draft.model}`, 5.6],
  ];
  if (data.separateBatch && data.draft.batch.trim()) productEntries.push([`Batch Number: ${data.draft.batch}`, 5.6]);
  if (!barcode && data.draft.ean13.trim()) productEntries.push([`Traceability Code: ${data.draft.ean13}`, 5.6]);
  const sections = [
    createTextSection(doc, assets, '产品基本信息', sectionX, sectionWidth, productEntries, { referenceHeight: 11.1 }),
    createTextSection(doc, assets, '制造商', sectionX, sectionWidth, [
      [`Manufacturer: ${data.manufacturer.name}`, 5.4],
      [`Address: ${data.manufacturer.address}`, 5.4],
      [`E-mail: ${data.manufacturer.email}`, 5.4],
    ], { referenceHeight: 10.3 }),
    createTextSection(doc, assets, 'EU REP', repTextX, sectionX + sectionWidth - repTextX, [
      [`Name: ${data.euRep.name}`, 5.3],
      [`Address: ${data.euRep.address}`, 5.3],
      [`E-mail: ${data.euRep.email}`, 5.3],
    ], { referenceHeight: 11, minimumHeight: REP_LOGO_HEIGHT }),
  ];
  if (data.draft.warningId === 'choking') sections.push(createTextSection(doc, assets, '安全警示语', sectionX, sectionWidth, [
    ['WARNING:', 5.6], ...gpsrLabelLanguages.map((language): [string, number] => [plasticBagWarning[language], 5]),
  ], { referenceHeight: 20.1, strokeWidth: 0.08 }));
  const bottomColumns = {
    leftX: sectionX, leftWidth, dividerX: sectionX + leftWidth, rightX: sectionX + leftWidth,
    rightWidth: sectionWidth - leftWidth, top: bottomSectionTop,
    bottom: frame.y + frame.height,
  };
  const { ends, fits } = layoutTextSections(sections, frame.y, bottomColumns.top);
  lines.push(...sections.flatMap((section) => section.lines));
  (bottomHeight ? ends : ends.slice(0, -1)).forEach(addRule);
  const [, manufacturerEnd, repEnd] = ends;
  const logoCenterY = (manufacturerEnd + repEnd) / 2;
  const euRepLogo = { x: sectionX, y: logoCenterY - REP_LOGO_HEIGHT / 2, width: REP_LOGO_WIDTH, height: REP_LOGO_HEIGHT, dividerX: sectionX + REP_LOGO_WIDTH * 0.4 };
  // 标志使用大写字母的实际高度居中，预览和 PDF 使用同一描边宽度。
  const logoBaseline = logoCenterY + REP_LOGO_FONT_SIZE * MM_PER_PT * 0.357;
  addCenteredText(doc, lines, 'EU', 'EU REP 标志', sectionX + REP_LOGO_WIDTH * 0.2, logoBaseline, REP_LOGO_FONT_SIZE, assets, REP_LOGO_STROKE_WIDTH);
  addCenteredText(doc, lines, 'REP', 'EU REP 标志', sectionX + REP_LOGO_WIDTH * 0.7, logoBaseline, REP_LOGO_FONT_SIZE, assets, REP_LOGO_STROKE_WIDTH);

  // 按图标实际宽度排布，三个全选时仍保留各标志之间的空白。
  const iconWidths = iconIds.map((id) => gpsrIconDimensions(id).width);
  const iconGap = Math.min(4, (leftWidth - iconWidths.reduce((sum, value) => sum + value, 0)) / (iconIds.length + 1));
  let iconX = codeCenter - (iconWidths.reduce((sum, value) => sum + value, 0) + iconGap * (iconIds.length - 1)) / 2;
  const selectedIcons: LabelIcon[] = iconIds.map((id) => {
    const { width, height } = gpsrIconDimensions(id);
    const icon = { id, x: iconX, y: bottomSectionTop + (iconRow - height) / 2, width, height, monochrome: true };
    iconX += width + iconGap;
    return icon;
  });

  if (barcode) {
    barcode.y += bottomSectionTop;
    addCenteredText(doc, lines, barcode.value, '商品条码', codeCenter, barcode.y + BARCODE_HEIGHT + 2, 5.2, assets);
  }
  let qrCode: GpsrLabelLayout['qrCode'] = null;
  if (hasQrCode) {
    try {
      qrCode = createLabelQrCode(data.draft.manualUrl.trim(), qrCenter, bottomSectionTop + 0.5, QR_SIZE);
      addCenteredText(doc, lines, 'Manual/Ръководство/Útmutató', '说明书二维码', qrCenter, bottomColumns.bottom - 1, 4.5, assets);
    } catch { errors.push('说明书地址过长，无法生成二维码。'); }
  }

  if (!fits) errors.push('标签文字区域超出标签高度，请缩短产品或企业信息，或选择更大尺寸。');
  if (iconGap < 0) errors.push('标志区域超出标签宽度。');
  const regionEnds: Record<string, number> = {
    产品基本信息: ends[0],
    制造商: ends[1],
    'EU REP': ends[2],
    安全警示语: ends[3],
  };
  for (const line of lines) {
    const lineWidth = line.runs.reduce((sum, run) => sum + run.width, 0);
    if (line.x < margin - 0.001 || line.x + lineWidth > width - margin + 0.001 || line.y > height - margin - 0.5) {
      if (!errors.some((error) => error.startsWith(`${line.region}区域超出`))) errors.push(`${line.region}区域超出标签可打印边界，请调整内容或选择更大尺寸。`);
    }
    const regionEnd = regionEnds[line.region];
    if (regionEnd !== undefined && line.y + line.fontSize * MM_PER_PT * 0.08 > regionEnd) {
      if (!errors.some((error) => error.startsWith(`${line.region}区域超出`))) errors.push(`${line.region}区域超出标签可打印高度，请缩短内容或选择更大尺寸。`);
    }
  }
  return {
    width, height, margin, valid: errors.length === 0, errors, lines, icons: selectedIcons,
    frame, rules, euRepLogo, bottomColumns, barcode, qrCode, assets,
  };
}

export function gpsrLabelLayoutToSvg(layout: GpsrLabelLayout) {
  const lines = layout.lines.map((line) => {
    let x = line.x;
    const spans = line.runs.map((run) => {
      const span = `<tspan x="${x}" font-family="${previewFontFamilies[run.font]}" textLength="${run.width}" lengthAdjust="spacingAndGlyphs">${escapeXml(run.text)}</tspan>`;
      x += run.width;
      return span;
    }).join('');
    const stroke = line.strokeWidth ? ` stroke="#000" stroke-width="${line.strokeWidth}"` : '';
    return `<text x="${line.x}" y="${line.y}" font-size="${line.fontSize * MM_PER_PT}" font-weight="400" fill="#000"${stroke}>${spans}</text>`;
  }).join('');
  const barcode = layout.barcode ? codeSvg(layout.barcode) : '';
  const qr = layout.qrCode ? codeSvg(layout.qrCode) : '';
  const frame = `<rect x="${layout.frame.x}" y="${layout.frame.y}" width="${layout.frame.width}" height="${layout.frame.height}" fill="none" stroke="#111" stroke-width="0.3"/>`;
  const rules = layout.rules.map((rule) => `<line x1="${rule.x1}" y1="${rule.y1}" x2="${rule.x2}" y2="${rule.y2}" stroke="#111" stroke-width="0.3"/>`).join('');
  const logo = `<rect x="${layout.euRepLogo.x}" y="${layout.euRepLogo.y}" width="${layout.euRepLogo.width}" height="${layout.euRepLogo.height}" fill="none" stroke="#000" stroke-width="0.6"/><line x1="${layout.euRepLogo.dividerX}" y1="${layout.euRepLogo.y}" x2="${layout.euRepLogo.dividerX}" y2="${layout.euRepLogo.y + layout.euRepLogo.height}" stroke="#000" stroke-width="0.6"/>`;
  const label = layout.valid ? 'GPSR 标签预览' : 'GPSR 标签预览，存在排版错误';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}mm" height="${layout.height}mm" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${label}" xml:space="preserve"><rect width="100%" height="100%" fill="#fff"/>${frame}${rules}${logo}${lines}${layout.icons.map(iconSvg).join('')}${barcode}${qr}</svg>`;
}

async function drawGpsrLabelPage(doc: jsPDF, layout: GpsrLabelLayout) {
  await installFonts(doc);
  doc.setDrawColor(20, 20, 20); doc.setLineWidth(0.3); doc.rect(layout.frame.x, layout.frame.y, layout.frame.width, layout.frame.height);
  doc.setLineWidth(0.3);
  for (const rule of layout.rules) doc.line(rule.x1, rule.y1, rule.x2, rule.y2);
  doc.setDrawColor(0);
  doc.setLineWidth(0.6); doc.rect(layout.euRepLogo.x, layout.euRepLogo.y, layout.euRepLogo.width, layout.euRepLogo.height);
  doc.line(layout.euRepLogo.dividerX, layout.euRepLogo.y, layout.euRepLogo.dividerX, layout.euRepLogo.y + layout.euRepLogo.height);
  for (const line of layout.lines) drawTextLine(doc, line);
  for (const icon of layout.icons) drawIcon(doc, icon);
  doc.setFillColor(0, 0, 0);
  for (const code of [layout.barcode, layout.qrCode]) {
    if (code) for (const { x, y, width, height } of codeRectangles(code)) doc.rect(x, y, width, height, 'F');
  }
}

export async function createGpsrLabelPdf(data: GpsrLabelData) {
  return createGpsrLabelBatchPdf([data]);
}

export async function createGpsrLabelBatchPdf(data: readonly GpsrLabelData[], onProgress?: (completed: number, total: number) => void) {
  if (!data.length) throw new Error('请至少勾选一个 SKU。');
  const layouts = [];
  for (const item of data) {
    const layout = await createGpsrLabelLayout(item);
    if (!layout.valid) throw new Error(layout.errors.join('\n'));
    layouts.push(layout);
  }
  const first = layouts[0];
  const doc = new jsPDF({ unit: 'mm', format: [first.width, first.height], orientation: first.width > first.height ? 'landscape' : 'portrait', compress: true, putOnlyUsedFonts: true });
  for (let index = 0; index < layouts.length; index += 1) {
    const layout = layouts[index];
    if (index > 0) doc.addPage([layout.width, layout.height], layout.width > layout.height ? 'landscape' : 'portrait');
    await drawGpsrLabelPage(doc, layout);
    onProgress?.(index + 1, layouts.length);
  }
  doc.setProperties({ title: 'GPSR product safety labels', subject: 'Print at actual size / 100%' });
  return doc;
}

export async function exportGpsrLabel(data: GpsrLabelData) {
  const doc = await createGpsrLabelPdf(data);
  doc.save(gpsrLabelFileName(data.draft.ean13, 'pdf'));
}

export async function exportGpsrLabelBatch(data: readonly GpsrLabelData[], onProgress?: (completed: number, total: number) => void) {
  const doc = await createGpsrLabelBatchPdf(data, onProgress);
  doc.save(gpsrLabelFileName(data[0]?.draft.ean13 ?? '', 'pdf'));
}
