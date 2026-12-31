import { useEffect, useState } from 'react';
import type { Company, GpsrLabelDraft } from '../../plugin/src/types';
import { GpsrLabelPreview } from '../../plugin/src/components/GpsrLabelPreview';
import { GpsrLabelSettings } from '../../plugin/src/components/GpsrLabelSettings';
import { createDefaultGpsrLabelDraft, gpsrLabelLanguages } from '../../plugin/src/utils/gpsrLabel';
import { gs1Ean13Warning, isValidEan13 } from '../../plugin/src/utils/gpsrBarcode';
import { materialOptions } from '../../plugin/src/utils/gpsrMaterials';
import { exportGpsrLabel } from '../../plugin/src/utils/pdf/gpsrLabel';
import { exportGpsrLabelImage } from '../../plugin/src/utils/gpsrLabelImage';

const blank = { name: '', email: '', address: '', phone: '' };
const languages = { zh: '中文 · 仅供核对', ro: '罗马尼亚语 RO', bg: '保加利亚语 BG', hu: '匈牙利语 HU' };
const companyFields = [['name','公司名称'],['email','电子邮箱'],['address','联系地址']] as const;

function CompanyEditor({ role, value, onChange }: {
  role: 'euRep' | 'manufacturer'; value: Company; onChange: (next: Company) => void;
}) {
  const storageKey = 'emag.label.' + role;
  const [templates, setTemplates] = useState<Company[]>([]);
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    function load() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
        if (!Array.isArray(saved) || !saved.every(item => companyFields.every(([key]) => typeof item?.[key] === 'string'))) {
          throw new Error('模板格式不正确');
        }
        setTemplates(saved);
        setReady(true);
      } catch { setReady(false); setStatus('本机模板不可用，仍可手动填写。'); }
    }
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [storageKey]);

  function save(remove = false) {
    const name = remove ? selected : value.name.trim();
    if (!remove && companyFields.some(([key]) => !value[key].trim())) return setStatus('请先补全公司名称、邮箱和地址。');
    const other = templates.filter(item => item.name !== name);
    if (!remove && other.length < templates.length && !window.confirm('覆盖同名企业模板？')) return;
    const next = remove ? other : [...other, { ...value, name }];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTemplates(next);
      setSelected(remove ? '' : name);
      setStatus(remove ? '模板已删除，当前表单保留。' : '已保存到本机。');
    } catch { setStatus('本机模板保存失败，当前表单保留。'); }
  }
  return <section>
    <h2>{role === 'euRep' ? '欧盟责任人 · EU REP' : '制造商 · Manufacturer'}</h2>
    <div className="toolbar">
      <select aria-label="企业模板" value={selected} onChange={event => {
        const match = templates.find(item => item.name === event.target.value);
        setSelected(event.target.value);
        setStatus('');
        if (match) onChange(match);
      }}>
        <option value="">选择本机模板</option>
        {templates.map(company => <option key={company.name}>{company.name}</option>)}
      </select>
      <button disabled={!ready} onClick={() => save()}>保存模板</button>
      <button disabled={!ready || !selected} onClick={() => { if (window.confirm('删除已选模板？')) save(true); }}>删除</button>
    </div>
    {status && <p role="status">{status}</p>}
    <div className="form-grid">{companyFields.map(([key, label]) =>
      <label key={key} className={key === 'address' ? 'wide' : ''}>{label}
        <input maxLength={300} type={key === 'email' ? 'email' : 'text'} value={value[key]}
          onChange={event => { onChange({ ...value, [key]: event.target.value }); setStatus(''); }}/>
      </label>)}</div>
  </section>;
}

export default function LabelWorkspace() {
  const [draft, setDraft] = useState<GpsrLabelDraft>(() => ({ ...createDefaultGpsrLabelDraft(), batch: '', warningId: 'none' }));
  const [manufacturer, setManufacturer] = useState(blank);
  const [euRep, setEuRep] = useState(blank);
  const [valid, setValid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const data = { draft, manufacturer, euRep, separateBatch: true };
  function update<K extends keyof GpsrLabelDraft>(key: K, value: GpsrLabelDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }
  async function download(format: 'PDF' | 'PNG') {
    if (busy || !valid) return;
    setBusy(true);
    try {
      await (format === 'PDF' ? exportGpsrLabel(data) : exportGpsrLabelImage(data));
      setMessage(format + ' 已生成并发起下载。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导出失败，请检查标签资料。');
    } finally { setBusy(false); }
  }

  const custom = draft.customMaterial ?? { ro: '', bg: '', hu: '' };
  return <div className="work-area"><div className="section-wrap workspace label-editor">
    <div className="editor" onChange={() => setMessage('')}>
      <section><h2>商品信息</h2>
        <p>填写中文及三个销售市场的品名。仅主动保存的企业模板会保留在本机，离开页面前请导出。</p>
        <div className="form-grid">
          {(['zh', ...gpsrLabelLanguages] as const).map(key => <label key={key}>{languages[key]}
            <input maxLength={250} value={draft.productName[key]} onChange={event => update('productName', { ...draft.productName, [key]: event.target.value })}/>
          </label>)}
          <label>产品型号<input value={draft.model} maxLength={120} onChange={event => update('model', event.target.value)}/></label>
          <label>生产批次 · 选填<input value={draft.batch} maxLength={120} onChange={event => update('batch', event.target.value)}/></label>
          <label className="wide">产品材质<select value={draft.material} onChange={event => update('material', event.target.value as GpsrLabelDraft['material'])}>
            <option value="">选择材质</option>
            {materialOptions.map(item => <option key={item.id} value={item.id}>{item.label} · {item.en}</option>)}
            <option value="custom">自定义三语材质</option>
          </select></label>
          {draft.material === 'custom' && gpsrLabelLanguages.map(key => <label key={key}>材质 {key.toUpperCase()}
            <input maxLength={120} value={custom[key]} onChange={event => update('customMaterial', { ...custom, [key]: event.target.value })}/>
          </label>)}
        </div>
      </section>
      <CompanyEditor role="manufacturer" value={manufacturer} onChange={setManufacturer}/>
      <CompanyEditor role="euRep" value={euRep} onChange={setEuRep}/>
      <section><h2>商品追溯</h2>
        <div className="form-grid">
          <label>EAN-13 / 内部追溯码<input value={draft.ean13} maxLength={120} onChange={event => update('ean13', event.target.value)}/></label>
          <label>说明书或安全声明网址<input type="url" placeholder="https://" value={draft.manualUrl} maxLength={2000} onChange={event => update('manualUrl', event.target.value)}/></label>
        </div>
        {draft.ean13 && <p>{isValidEan13(draft.ean13) ? 'EAN-13 校验位正确。' : gs1Ean13Warning}</p>}
        <p>可打印的追溯码使用 Code 128，过长或无法编码时改印文字。网址生成二维码。</p>
      </section>
      <GpsrLabelSettings draft={draft} onField={update}/>
    </div>
    <aside className="inspector">
      <GpsrLabelPreview data={data} onValidity={setValid}/>
      <div className="actions">
        <button className="button button-primary" disabled={!valid || busy} onClick={() => download('PDF')}>导出 PDF</button>
        <button className="button outline" disabled={!valid || busy} onClick={() => download('PNG')}>导出 PNG</button>
      </div>
      <p role="status">{busy ? '正在本机生成文件…' : message}</p>
      <p>请复核经营者信息、警示和标志适用性。<a className="link" href="/guides/gpsr/">查看 GPSR 指南</a></p>
    </aside>
  </div></div>;
}
