import { useEffect, useRef, useState } from 'react';
import type { Company, GpsrLabelDraft, ProductNameLanguage } from '../../plugin/src/types';
import { GpsrLabelPreview } from '../../plugin/src/components/GpsrLabelPreview';
import { GpsrLabelSettings } from '../../plugin/src/components/GpsrLabelSettings';
import { createDefaultGpsrLabelDraft, gpsrLabelLanguages } from '../../plugin/src/utils/gpsrLabel';
import { gs1Ean13Warning, isValidEan13 } from '../../plugin/src/utils/gpsrBarcode';
import { materialOptions } from '../../plugin/src/utils/gpsrMaterials';
import { exportGpsrLabel } from '../../plugin/src/utils/pdf/gpsrLabel';
import { exportGpsrLabelImage } from '../../plugin/src/utils/gpsrLabelImage';
import { labelNameLimit, productTitleLimit } from '../../plugin/src/utils/gpsrNameProtocol';
import { productNameLanguages } from '../../plugin/src/utils/productNameSource';
import { refineWebsiteProductName, translateWebsiteProductName } from './gpsrProductNameService';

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
  const [nameAction, setNameAction] = useState<'refine' | 'translate' | null>(null);
  const [nameMessage, setNameMessage] = useState('');
  const nameOperation = useRef(0);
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
  function updateNameSource(value: NonNullable<GpsrLabelDraft['productNameSource']>) {
    nameOperation.current += 1;
    setNameAction(null);
    setNameMessage('原文或语言已更新，请核对品名后重新翻译。');
    setDraft(current => ({ ...current, productNameSource: value, productNameRefined: '',
      productName: { zh: '', ro: '', bg: '', hu: '' } }));
  }
  function updateShortName(value: string) {
    nameOperation.current += 1;
    setNameAction(null);
    setNameMessage('短品名已更新，请重新翻译。');
    setDraft(current => ({ ...current, productNameRefined: value }));
  }
  async function refineName() {
    const operation = ++nameOperation.current;
    const source = draft.productNameSource ?? { text: draft.productName.zh, language: 'zh-CN' as const };
    setNameAction('refine');
    setNameMessage('正在提炼短品名…');
    try {
      const refined = await refineWebsiteProductName(source.text, source.language);
      if (operation !== nameOperation.current) return;
      setDraft(current => ({ ...current, productNameSource: source, productNameRefined: refined }));
      setNameMessage('短品名已填入，请核对后翻译。');
    } catch (error) {
      if (operation === nameOperation.current) setNameMessage(error instanceof Error ? error.message : '提炼失败，请重试或手填短品名。');
    } finally {
      if (operation === nameOperation.current) setNameAction(null);
    }
  }
  async function translateNames() {
    const operation = ++nameOperation.current;
    const source = draft.productNameSource ?? { text: draft.productName.zh, language: 'zh-CN' as const };
    setNameAction('translate');
    setNameMessage('正在请求翻译…');
    try {
      const translated = await translateWebsiteProductName(draft.productNameRefined?.trim() || source.text, source.language);
      if (operation !== nameOperation.current) return;
      setDraft(current => ({ ...current, productNameSource: source, productName: translated }));
      setNameMessage('中文对照和三语品名已填入，请核对后再导出。');
    } catch (error) {
      if (operation === nameOperation.current) setNameMessage(error instanceof Error ? error.message : '翻译失败，请稍后重试。');
    } finally {
      if (operation === nameOperation.current) setNameAction(null);
    }
  }
  return <div className="work-area"><div className="section-wrap workspace label-editor">
    <div className="editor" onChange={() => setMessage('')}>
      <section><h2>商品信息</h2>
        <p>填写商品原标题，提炼可编辑的短品名，再生成中文对照与三语品名。仅主动保存的企业模板会保留在本机，离开页面前请导出。</p>
        <div className="form-grid">
          <label className="wide">商品原始品名<textarea maxLength={productTitleLimit} rows={3}
            value={draft.productNameSource?.text ?? draft.productName.zh}
            onChange={event => updateNameSource({ text: event.target.value, language: draft.productNameSource?.language ?? 'zh-CN' })}/></label>
          <label>原文语言<select value={draft.productNameSource?.language ?? 'zh-CN'}
            onChange={event => updateNameSource({ text: draft.productNameSource?.text ?? draft.productName.zh,
            language: event.target.value as ProductNameLanguage | '' })}>
            <option value="">请选择原文语言</option>
            {productNameLanguages.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>短品名<input maxLength={labelNameLimit} value={draft.productNameRefined ?? ''}
            placeholder="可编辑，留空时翻译原标题" onChange={event => updateShortName(event.target.value)}/></label>
          <div className="wide gpsr-name-actions">
            <button type="button" disabled={Boolean(nameAction) || !draft.productNameSource?.text.trim()} onClick={() => { void refineName(); }}>
              {nameAction === 'refine' ? '正在提炼…' : '提炼品名'}
            </button>
            <button type="button" disabled={Boolean(nameAction) || !(draft.productNameRefined?.trim() || draft.productNameSource?.text.trim()) || !draft.productNameSource?.language}
              onClick={() => { void translateNames(); }}>
              {nameAction === 'translate' ? '正在翻译…' : '翻译并生成三语品名'}
            </button>
          </div>
          {nameMessage && <p className="wide" role="status">{nameMessage}</p>}
          {(['zh', ...gpsrLabelLanguages] as const).map(key => <label key={key}>{languages[key]}
            <input maxLength={labelNameLimit} value={draft.productName[key]} onChange={event => {
              nameOperation.current += 1;
              setNameAction(null);
              update('productName', { ...draft.productName, [key]: event.target.value });
              setNameMessage('');
            }}/>
          </label>)}
          <label className="wide">产品材质<select value={draft.material} onChange={event => update('material', event.target.value as GpsrLabelDraft['material'])}>
            <option value="">选择材质</option>
            {materialOptions.map(item => <option key={item.id} value={item.id}>{item.label} · {item.en}</option>)}
            <option value="custom">自定义三语材质</option>
          </select></label>
          {draft.material === 'custom' && gpsrLabelLanguages.map(key => <label key={key}>材质 {key.toUpperCase()}
            <input maxLength={120} value={custom[key]} onChange={event => update('customMaterial', { ...custom, [key]: event.target.value })}/>
          </label>)}
          <label>产品编号<input value={draft.model} maxLength={80} onChange={event => update('model', event.target.value)}/></label>
          <label>产品尺寸 · 选填<input value={draft.productSize ?? ''} maxLength={80} onChange={event => update('productSize', event.target.value)}/></label>
        </div>
      </section>
      <CompanyEditor role="euRep" value={euRep} onChange={setEuRep}/>
      <CompanyEditor role="manufacturer" value={manufacturer} onChange={setManufacturer}/>
      <section><h2>商品追溯</h2>
        <div className="form-grid">
          <label>EAN-13 / 内部追溯码<input value={draft.ean13} maxLength={120} onChange={event => update('ean13', event.target.value)}/></label>
          <label>说明书或安全声明网址<input type="url" placeholder="https://" value={draft.manualUrl} maxLength={2000} onChange={event => update('manualUrl', event.target.value)}/></label>
        </div>
        {draft.ean13 && <p>{isValidEan13(draft.ean13) ? 'EAN-13 校验位正确。' : gs1Ean13Warning}</p>}
        <p>生产批次可作为内部追溯标识填写在追溯码中。可打印的追溯码使用 Code 128，过长或无法编码时改印文字。网址生成二维码。</p>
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
