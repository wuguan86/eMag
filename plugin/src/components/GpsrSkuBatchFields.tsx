import { Plus, WandSparkles, X } from 'lucide-react';
import type { GpsrSkuRow } from '../utils/gpsrSkuBatch';
import { gs1Ean13Warning, isValidEan13 } from '../utils/gpsrBarcode';

export function GpsrSkuBatchFields({ rows, onChange, onAdd, onNumber, onRemove }: {
  rows: GpsrSkuRow[];
  onChange: (id: string, key: keyof GpsrSkuRow, value: string | boolean) => void;
  onAdd: () => void;
  onNumber: () => void;
  onRemove: (id: string) => void;
}) {
  return <section className="gpsr-sku-batch" aria-label="多 SKU 批量导出">
    <div className="gpsr-sku-actions">
      <button className="button subtle" type="button" onClick={onAdd}><Plus size={14}/>添加一行规格</button>
      <button className="button subtle" type="button" onClick={onNumber}><WandSparkles size={14}/>按顺序生成产品编号</button>
    </div>
    {rows.map((row, index) => <div className="gpsr-sku-row" key={row.id}>
      <label className="gpsr-sku-select"><input type="checkbox" checked={row.selected} onChange={(event) => onChange(row.id, 'selected', event.target.checked)}/><span>导出</span></label>
      <label>规格名称<input aria-label={`规格名称 ${index + 1}`} value={row.name} onChange={(event) => onChange(row.id, 'name', event.target.value)} placeholder="颜色 / 尺码"/></label>
      <label className="required">产品编号<input aria-label={`产品编号 ${index + 1}`} required value={row.batch} onChange={(event) => onChange(row.id, 'batch', event.target.value)}/></label>
      <label className="required">EAN-13 / 追溯码<input aria-label={`EAN-13 / 追溯码 ${index + 1}`} required value={row.ean13} onChange={(event) => onChange(row.id, 'ean13', event.target.value)}/></label>
      {row.ean13 && !isValidEan13(row.ean13) && <p className="notice amber" role="status">{gs1Ean13Warning}</p>}
      <button className="button subtle gpsr-sku-remove" type="button" aria-label={`删除规格 ${index + 1}`} onClick={() => onRemove(row.id)}><X size={14}/></button>
    </div>)}
    {!rows.length && <p className="helper">导入 1688 规格或手动添加规格行。</p>}
  </section>;
}
