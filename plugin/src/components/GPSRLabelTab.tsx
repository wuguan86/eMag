import { useCallback, useMemo, useRef, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import type { Company, ProductSnapshot } from '../types';
import { useComplianceProfile } from '../storage/profile';
import { useGpsrLabelDraft } from '../storage/gpsrLabelDraft';
import { flushStorage } from '../storage/localStore';
import { exportGpsrLabel, exportGpsrLabelBatch } from '../utils/pdf/gpsrLabel';
import { createProductNumbers, mergeGpsrSkuData, type GpsrSkuRow } from '../utils/gpsrSkuBatch';
import { exportGpsrLabelImage } from '../utils/gpsrLabelImage';
import { CompanyFields } from './CompanyFields';
import { FeedbackDialog } from './FeedbackDialog';
import { GpsrLabelPreview } from './GpsrLabelPreview';
import { GpsrLabelSettings } from './GpsrLabelSettings';
import { GpsrProductFields } from './GpsrProductFields';
import { GpsrTraceabilityFields } from './GpsrTraceabilityFields';
import { useGpsrProductNames } from './useGpsrProductNames';
import { GpsrSkuBatchFields } from './GpsrSkuBatchFields';
import { readCurrent1688Skus } from '../utils/productImport';

export function GPSRLabelTab({ product, is1688Page = false }: { product: ProductSnapshot | null; is1688Page?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const label = useGpsrLabelDraft();
  const names = useGpsrProductNames(label, product);
  const companyFields = useComplianceProfile();
  const [exportMessage, setExportMessage] = useState('');
  const [exporting, setExporting] = useState(false);
  const [previewValid, setPreviewValid] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [skuRows, setSkuRows] = useState<GpsrSkuRow[]>([]);
  const [appendStatus, setAppendStatus] = useState('');
  const onPreviewValidity = useCallback((valid: boolean) => setPreviewValid(valid), []);
  const data = useMemo(() => ({ draft: label.draft, euRep: companyFields.profile.euRep, manufacturer: companyFields.profile.manufacturer }), [label.draft, companyFields.profile.euRep, companyFields.profile.manufacturer]);
  const onImportedProduct = ({ skus, model }: { skus: string[]; model: string }) => {
    if (skus.length) {
      const numbers = createProductNumbers(skus.length, model);
      setSkuRows(skus.map((name, index) => ({ id: crypto.randomUUID(), selected: true, name, batch: numbers[index], ean13: '' })));
    }
  };

  const appendCurrentSkus = async () => {
    setAppendStatus('正在读取 1688 当前规格…');
    try {
      const skus = await readCurrent1688Skus();
      setSkuRows((currentRows) => {
        const existingNames = new Set(currentRows.map((row) => row.name.trim()).filter(Boolean));
        const newNames = [...new Set(skus.map((name) => name.trim()).filter((name) => name && !existingNames.has(name)))];
        if (!newNames.length) return currentRows;
        const base = label.draft.model.trim();
        const foundLargestNumber = currentRows.reduce((largest, row) => {
          const batch = row.batch.trim();
          const suffix = batch.startsWith(base ? `${base}-` : 'SKU-') ? batch.slice((base ? `${base}-` : 'SKU-').length) : '';
          return /^\d+$/.test(suffix) ? Math.max(largest, Number(suffix)) : largest;
        }, 0);
        const largestNumber = foundLargestNumber || currentRows.length;
        const numbers = createProductNumbers(largestNumber + newNames.length, base).slice(largestNumber);
        return [...currentRows, ...newNames.map((name, index) => ({ id: crypto.randomUUID(), selected: true, name, batch: numbers[index], ean13: '' }))];
      });
      const addedCount = skus.map((name) => name.trim()).filter((name, index, allNames) => name && allNames.indexOf(name) === index
        && !skuRows.some((row) => row.name.trim() === name)).length;
      setAppendStatus(addedCount ? `已追加 ${addedCount} 个当前规格。` : '当前规格均已存在，没有重复追加。');
    } catch (error) {
      setAppendStatus(error instanceof Error ? error.message : '读取 1688 当前规格失败，请重试。');
    }
  };

  const updateCompany = (role: 'euRep' | 'manufacturer', key: keyof Company, value: string) => {
    (role === 'euRep' ? companyFields.setEuRep : companyFields.setManufacturer)(key, value);
  };

  const exportFile = async (format: 'pdf' | 'png') => {
    if (exporting || !previewValid) return;
    setExporting(true);
    const formatName = format === 'pdf' ? 'PDF' : 'PNG 图片';
    setExportMessage(`正在准备本地 ${formatName}…`);
    try {
      await flushStorage();
      if (format === 'pdf' && batchMode) {
        if (!label.draft.material) throw new Error('请先填写产品材质。');
        const selected = mergeGpsrSkuData(data, skuRows);
        if (!selected.length) throw new Error('请至少勾选一个 SKU。');
        if (selected.some((item) => !item.draft.batch)) throw new Error('请填写每个已勾选 SKU 的产品编号。');
        if (selected.some((item) => !item.draft.ean13)) throw new Error('请填写每个已勾选 SKU 的 EAN-13 / 追溯码。');
        await exportGpsrLabelBatch(selected, (completed, total) => setExportMessage(`正在生成第 ${completed}/${total} 页标签…`));
      } else if (format === 'pdf') await exportGpsrLabel(data);
      else await exportGpsrLabelImage(data);
      setExportMessage(`${formatName} 已生成并发起下载。`);
    } catch (error) {
      console.warn(`GPSR 标签 ${formatName} 导出失败，当前表单已保留。`, error);
      setExportMessage(error instanceof Error ? error.message : `${formatName} 导出失败，请检查表单后重试。`);
    } finally { setExporting(false); }
  };

  return <div className="gpsr-label-tab" ref={container}>
    <div className="gpsr-label-content">
    {label.loading && <p className="section helper" role="status">正在读取本地标签资料…</p>}
    <nav className="gpsr-section-nav" aria-label="GPSR 标签分区">
      {[
        ['gpsr-product', '产品信息'], ['gpsr-eu-rep', 'EU REP'], ['gpsr-manufacturer', '制造商'],
        ['gpsr-traceability', '追溯码'], ['gpsr-settings', '标签设置'], ['gpsr-preview', '预览'],
      ].map(([id, title]) => <button key={id} type="button" onClick={() => {
        // 只定位当前工具容器，兼容商品页 Shadow DOM 并避免改动宿主页面地址。
        container.current?.querySelector(`#${id}`)?.scrollIntoView({ block: 'start', behavior: 'auto' });
      }}>{title}</button>)}
    </nav>
    <GpsrProductFields sectionId="gpsr-product" draft={label.draft} onField={label.setField} names={names} onImportedProduct={onImportedProduct}/>
    <CompanyFields sectionId="gpsr-eu-rep" company={companyFields.profile.euRep} onChange={(key, value) => updateCompany('euRep', key, value)} gpsr
      headingAction={<button className="gpsr-service-link" type="button" onClick={() => setServiceOpen(true)}>没有欧代？点击特惠办理</button>}/>
    <CompanyFields sectionId="gpsr-manufacturer" manufacturer company={companyFields.profile.manufacturer} onChange={(key, value) => updateCompany('manufacturer', key, value)} gpsr/>
    <GpsrTraceabilityFields sectionId="gpsr-traceability" draft={label.draft} onField={label.setField}/>
    <section className="section gpsr-batch-section" aria-label="追溯码与导出模式">
      <h2 className="section-title">追溯码 / 导出模式</h2>
      <div className="gpsr-mode-switch" role="group" aria-label="导出模式">
        <button className={!batchMode ? 'active' : ''} type="button" aria-pressed={!batchMode} onClick={() => setBatchMode(false)}>单品导出</button>
        <button className={batchMode ? 'active' : ''} type="button" aria-pressed={batchMode} onClick={() => {
          if (!batchMode) setSkuRows((rows) => {
            const numbers = createProductNumbers(rows.length, label.draft.model);
            return rows.map((row, index) => ({ ...row, batch: row.batch || numbers[index] }));
          });
          setBatchMode(true);
        }}>多 SKU 批量导出</button>
      </div>
      {batchMode && <GpsrSkuBatchFields rows={skuRows} canAppend={is1688Page} appendStatus={appendStatus} onAppend={() => { void appendCurrentSkus(); }}
        onAdd={() => setSkuRows((rows) => [...rows, { id: crypto.randomUUID(), selected: true, name: '', batch: '', ean13: '' }])}
        onChange={(id, key, value) => setSkuRows((rows) => rows.map((row) => row.id === id ? { ...row, [key]: value } : row))}
        onRemove={(id) => setSkuRows((rows) => rows.filter((row) => row.id !== id))}
        onNumber={() => setSkuRows((rows) => {
          const numbers = createProductNumbers(rows.length, label.draft.model);
          return rows.map((row, index) => ({ ...row, batch: numbers[index] }));
        })}/ >}
    </section>
    <GpsrLabelSettings sectionId="gpsr-settings" draft={label.draft} onField={label.setField}/>
    <GpsrLabelPreview sectionId="gpsr-preview" data={data} onValidity={onPreviewValidity}/>
    </div>
    <div className="gpsr-export-bar">
      <button className="button primary full" type="button" disabled={exporting || !previewValid || (batchMode && !skuRows.some((row) => row.selected))} onClick={() => { void exportFile('pdf'); }}>
        {exporting ? <LoaderCircle size={16} className="spin"/> : <Download size={16}/>}
        {exporting ? '正在生成…' : batchMode ? '批量下载热敏打印 PDF' : '一键下载热敏打印 PDF'}
      </button>
      <button className="button secondary full gpsr-image-download" type="button" disabled={exporting || !previewValid} onClick={() => { void exportFile('png'); }}>
        <Download size={16}/>下载 PNG 图片
      </button>
      {exportMessage && <p className="export-message" role="status">{exportMessage}</p>}
    </div>
    {serviceOpen && <FeedbackDialog onClose={() => setServiceOpen(false)} title="欧盟责任人办理咨询" intro="可通过联系邮箱咨询 GPSR 欧盟责任人办理服务。"/>}
  </div>;
}
