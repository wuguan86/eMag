import type { GpsrLabelData } from '../types';

export interface GpsrSkuRow {
  id: string;
  selected: boolean;
  name: string;
  batch: string;
  ean13: string;
}

export function createSkuBatchNumbers(count: number, date = new Date()): string[] {
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return Array.from({ length: Math.max(0, count) }, (_, index) => `LOT-${stamp}-${String(index + 1).padStart(2, '0')}`);
}

export function createProductNumbers(count: number, baseNumber: string): string[] {
  const base = baseNumber.trim();
  return Array.from({ length: Math.max(0, count) }, (_, index) => base
    ? `${base}-${index + 1}`
    : `SKU-${String(index + 1).padStart(3, '0')}`);
}

export function mergeGpsrSkuData(data: GpsrLabelData, rows: readonly GpsrSkuRow[]): GpsrLabelData[] {
  return rows.filter((row) => row.selected).map((row) => ({
    ...data,
    draft: { ...data.draft, model: row.batch.trim(), batch: row.batch.trim(), ean13: row.ean13.trim() },
  }));
}
