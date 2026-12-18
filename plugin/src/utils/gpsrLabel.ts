import type { GpsrLabelDraft, GpsrLabelOrientation, GpsrLabelSize } from '../types';
import { materialOptions } from './gpsrMaterials';
import { isProductNameLanguage } from './productNameSource';

export const GPSR_LABEL_MARGIN_MM = 2;
const MAX_PAGE_MM = 5000;
export const gpsrLabelLanguages = ['ro', 'bg', 'hu'] as const;

export function gpsrLabelFileName(barcode: string, extension: 'pdf' | 'png') {
  // 保留前导零，并替换内部追溯码中不适用于文件名的字符。
  const name = Array.from(barcode.trim().slice(0, 100), (character) => character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '_' : character)
    .join('').replace(/[. ]+$/, '');
  return `${name || 'gpsr-product-label'}.${extension}`;
}

export const gpsrComplianceOptions = [
  { id: 'ce', label: 'CE 标志', hint: '仅限需强制 CE 认证类目勾选，纺织/普通日用品切勿误贴' },
  { id: 'age', label: '0-3岁儿童警示标志' },
  { id: 'choking', label: '塑料袋防窒息警示 (RO/BG/HU)' },
  { id: 'weee', label: 'WEEE 垃圾桶回收标志' },
] as const;

export const plasticBagWarning = {
  ro: 'Pentru a evita pericolul de sufocare, țineți această pungă de plastic departe de bebeluși și copii.',
  bg: 'За да избегнете опасност от задушаване, дръжте тази пластмасова торбичка далеч от бебета и деца.',
  hu: 'A fulladásveszély elkerülése érdekében tartsa ezt a műanyag zacskót csecsemőktől és gyermekektől távol.',
};

export function selectedLabelMaterial(draft: GpsrLabelDraft) {
  return draft.material === 'custom' ? draft.customMaterial : materialOptions.find((item) => item.id === draft.material);
}

const presetSizes: Record<Exclude<GpsrLabelSize, 'custom'>, readonly [number, number]> = {
  '70x80': [70, 80], '80x80': [80, 80], '100x100': [100, 100],
};

export function isValidManualUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch { return false; }
}

export function resolveGpsrPageSize(input: Pick<GpsrLabelDraft, 'labelSize' | 'customWidth' | 'customHeight' | 'orientation'>) {
  const [baseWidth, baseHeight] = input.labelSize === 'custom'
    ? [input.customWidth, input.customHeight]
    : presetSizes[input.labelSize as Exclude<GpsrLabelSize, 'custom'>] ?? [0, 0];
  if (!Number.isFinite(baseWidth) || !Number.isFinite(baseHeight) || baseWidth < 70 || baseHeight < 80) {
    throw new Error('自定义标签尺寸不得小于 70 × 80 mm。');
  }
  if (baseWidth > MAX_PAGE_MM || baseHeight > MAX_PAGE_MM) throw new Error('标签尺寸超出 PDF 支持范围。');
  if (input.orientation !== 0 && input.orientation !== 90) throw new Error('出纸方向无效。');
  const [width, height] = input.orientation === 90 ? [baseHeight, baseWidth] : [baseWidth, baseHeight];
  return { width, height, margin: GPSR_LABEL_MARGIN_MM };
}

export function createDefaultGpsrLabelDraft(now = new Date()): GpsrLabelDraft {
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  return {
    productName: { zh: '', ro: '', bg: '', hu: '' }, material: '', model: '', productSize: '', batch: `LOT-${date}`,
    ean13: '', manualUrl: '', labelSize: '70x80', customWidth: 70, customHeight: 80,
    orientation: 0 as GpsrLabelOrientation, icons: [], warningId: 'choking',
  };
}

export function isGpsrLabelDraft(value: unknown): value is GpsrLabelDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<GpsrLabelDraft>;
  const names = draft.productName as Partial<GpsrLabelDraft['productName']> | undefined;
  return typeof names?.zh === 'string' && typeof names.ro === 'string' && typeof names.bg === 'string' && typeof names.hu === 'string'
    && (draft.productNameSource === undefined || (typeof draft.productNameSource?.text === 'string'
      && (draft.productNameSource.language === '' || isProductNameLanguage(draft.productNameSource.language))))
    && (draft.productNameRefined === undefined || typeof draft.productNameRefined === 'string')
    && (draft.productNameRevision === undefined || typeof draft.productNameRevision === 'string')
    && (draft.material === '' || draft.material === 'custom' || materialOptions.some((item) => item.id === draft.material))
    && (draft.customMaterial === undefined || (draft.customMaterial !== null
      && gpsrLabelLanguages.every((language) => typeof draft.customMaterial?.[language] === 'string')))
    && ['model', 'batch', 'ean13', 'manualUrl'].every((key) => typeof draft[key as keyof GpsrLabelDraft] === 'string')
    && (draft.productSize === undefined || typeof draft.productSize === 'string')
    && (draft.labelSize === '70x80' || draft.labelSize === '80x80' || draft.labelSize === '100x100' || draft.labelSize === 'custom')
    && typeof draft.customWidth === 'number' && Number.isFinite(draft.customWidth)
    && typeof draft.customHeight === 'number' && Number.isFinite(draft.customHeight)
    && (draft.orientation === 0 || draft.orientation === 90)
    && Array.isArray(draft.icons) && draft.icons.every((icon) => ['ce', 'weee', 'age', 'triman'].includes(icon))
    && (draft.warningId === 'none' || draft.warningId === 'choking' || draft.warningId === 'fire');
}

export function hasCjkCharacters(value: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(value);
}
