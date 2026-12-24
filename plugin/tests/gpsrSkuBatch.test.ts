import { describe, expect, it } from 'vitest';
import { createDefaultGpsrLabelDraft } from '../src/utils/gpsrLabel';
import { createProductNumbers, createSkuBatchNumbers, mergeGpsrSkuData, type GpsrSkuRow } from '../src/utils/gpsrSkuBatch';

describe('GPSR 多 SKU 批量数据', () => {
  it('按本地日期和顺序生成批次号', () => {
    expect(createSkuBatchNumbers(3, new Date(2026, 11, 18))).toEqual([
      'LOT-20261218-01', 'LOT-20261218-02', 'LOT-20261218-03',
    ]);
    expect(createSkuBatchNumbers(0, new Date(2026, 11, 18))).toEqual([]);
  });

  it('优先按基础产品编号生成 SKU 序列，缺少基础编号时使用默认序列', () => {
    expect(createProductNumbers(3, 'AM7206')).toEqual(['AM7206-1', 'AM7206-2', 'AM7206-3']);
    expect(createProductNumbers(2, '')).toEqual(['SKU-001', 'SKU-002']);
  });

  it('仅合并已勾选 SKU，并为每页复制基础标签资料', () => {
    const data = { draft: { ...createDefaultGpsrLabelDraft(new Date(2026, 11, 18)), ean13: '5901234123457' },
      euRep: { name: 'EU', address: 'EU Street', email: 'eu@example.com', phone: '' },
      manufacturer: { name: 'Factory', address: 'Factory Street', email: 'factory@example.com', phone: '' } };
    const rows: GpsrSkuRow[] = [
      { id: 'a', selected: true, name: '红色 / S', batch: 'LOT-01', ean13: '5901234123457' },
      { id: 'b', selected: false, name: '蓝色 / M', batch: 'LOT-02', ean13: '5901234123457' },
    ];
    const pages = mergeGpsrSkuData(data, rows);
    expect(pages).toHaveLength(1);
    expect(pages[0].draft).toMatchObject({ model: 'LOT-01', batch: 'LOT-01', ean13: '5901234123457' });
    expect(pages[0].manufacturer).toEqual(data.manufacturer);
    expect(data.draft.batch).toBe('LOT-20261218');
    expect(mergeGpsrSkuData(data, [{ ...rows[0], ean13: '' }])[0].draft.ean13).toBe('');
  });
});
