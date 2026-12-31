import { lazy, Suspense, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { amount, estimate, initialFees, money, readTransfer, openProfit, type Change, type Fees, type FeeTool, type Market } from './fees';
import { FeeResults, ProfitResults } from './FeeResults';

const CategoryPicker = lazy(() => import('./CategoryPicker'));
const labels = {
  price: '含税售价', vat: 'VAT 税率', exchange: '汇率', procurement: '采购成本', shipping: '单件头程',
  commission: '佣金率', ad: '广告费率', settlement: '结汇损耗率', returns: '退货损耗率', target: '目标含税净利率',
  length: '包装长', width: '包装宽', height: '包装高', weight: '包装重量', days: '仓储天数',
  count: '库存数量', fbe: '单件履约费', storage: '单件仓储费', genius: '单件 Genius 费',
};

function Commission({ values, change, expanded }: { values: Fees; change: Change; expanded: boolean }) {
  const [open, setOpen] = useState(expanded);
  return <>
    <div className="block-title"><h2>类目佣金</h2>
      {values.market === 'RO' && <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '收起查询' : '查询类目'}</button>}
    </div>
    {open && values.market === 'RO' && <Suspense fallback={<p>正在加载本地费率表…</p>}>
      <CategoryPicker change={patch => { change(patch); setOpen(false); }}/>
    </Suspense>}
    <p>{values.category || '手动费率 · 请按商家合同核对'} · 按不含税售价计算</p>
  </>;
}

function StorageDates({ change }: { change: Change }) {
  const [entry, setEntry] = useState('');
  const [exit, setExit] = useState('');
  // 日期控件使用本地日历日期，按 UTC 日序相减，避免夏令时造成一天的偏差。
  const days = (Date.parse(exit) - Date.parse(entry)) / 86400000;
  const valid = Number.isSafeInteger(days) && days >= 0;
  return <details><summary>按入仓和出仓日期换算天数</summary>
    <div className="form-grid">
      <label>入仓日期<input type="date" value={entry} onChange={event => setEntry(event.target.value)}/></label>
      <label>预计出仓日期<input type="date" min={entry} value={exit} onChange={event => setExit(event.target.value)}/></label>
      <button className="link wide" disabled={!valid}
        onClick={() => change({ days: String(days), month: String(new Date(exit).getUTCMonth() + 1) })}>
        {valid ? '应用 ' + days + ' 天与出仓月份' : '请选择有效日期范围'}
      </button>
    </div>
  </details>;
}

export function FeeWorkspace({ tool }: { tool: FeeTool }) {
  const [values, setValues] = useState(() => initialFees());
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const profit = tool === 'profit';
  const ro = values.market === 'RO';
  const show = (name: FeeTool) => profit || tool === name;
  const result = estimate(values);
  const { currency, input } = result;

  useEffect(() => {
    const month = String(new Date().getMonth() + 1);
    setValues(current => ({ ...current, month }));
    if (!profit) return;
    try {
      const transfer = readTransfer();
      if (transfer) {
        setValues(transfer);
        setMessage('已带入试算参数。其余项目为示例或待填值，请逐项核对。');
      }
    } catch { setMessage('无法读取带入的费用，请手动填写。'); }
  }, [profit]);

  const change: Change = patch => {
    setValues(previous => ({ ...previous, ...patch }));
    setMessage('');
  };
  function reset(market: Market) {
    setRevision(previous => previous + 1);
    setValues({ ...initialFees(market), month: String(new Date().getMonth() + 1) });
    setMessage('');
  }
  function field(key: keyof typeof labels, unit: string) {
    const percent = unit === '%';
    const integer = key === 'days' || key === 'count';
    const positive = ['exchange','price','length','width','height','weight','count'].includes(key);
    const value = amount(values[key], percent ? 100 : Infinity);
    const invalid = !Number.isFinite(value) || (integer && !Number.isSafeInteger(value)) || (positive && !value);
    return <label>{key === 'exchange' ? '汇率 · 1 ' + currency : labels[key]}
      <span className="number-box"><input type="number" min={positive ? integer ? 1 : 0.000001 : 0} required
        aria-label={labels[key]} aria-invalid={invalid} step={integer ? 1 : 'any'} max={percent ? 100 : undefined}
        value={values[key]} onChange={event => change({ [key]: event.target.value, ...(key === 'commission' && { category: '' }) })}/>
        {unit}</span>
    </label>;
  }
  function fee(key: 'fbe' | 'storage' | 'genius', mode: 'autoFbe' | 'autoStorage' | 'autoGenius') {
    return <div className="form-grid">
      {ro && <label>计费方式<select value={values[mode] ? 'auto' : 'manual'} onChange={event => {
        const auto = event.target.value === 'auto';
        change({ [mode]: auto, ...(!auto && !values[key] && Number.isFinite(result[key]) && { [key]: String(result[key]) }) });
      }}><option value="auto">自动估算</option><option value="manual">手动填写</option></select></label>}
      {ro && values[mode] ? <label>{labels[key]}<output>{money(result[key], currency)}</output></label> : field(key, currency)}
    </div>;
  }

  function transfer() {
    try {
      openProfit(values);
    } catch { setMessage('当前浏览器无法暂存参数，请在利润计算器中手动输入。'); }
  }

  const dimensions = ro && (show('fbe') && values.autoFbe || show('storage') && values.autoStorage);
  return <div className="work-area"><div className="section-wrap workspace">
    <div className="editor" key={revision}>
      <section>
        <div className="block-title"><h2>试算条件</h2><button className="link" onClick={() => reset(values.market)}><RotateCcw size={15}/>重置</button></div>
        <div className="market-tabs">{([['RO','罗马尼亚'],['BG','保加利亚'],['HU','匈牙利']] as const).map(([market, name]) =>
          <button key={market} aria-pressed={values.market === market} onClick={() => { if (values.market !== market) reset(market); }}>{name} {market}</button>)}</div>
        <p>{ro ? 'RO 内置参考费率，预填数字为示例。切换站点会重置输入。' : '请按合同手填当地费用，不套用 RO 档位。切换站点会重置输入。'}</p>
        <div className="form-grid">
          {(show('commission') || show('genius')) && field('price', currency)}
          {show('commission') && field('vat', '%')}
          {profit && field('procurement','RMB')}{profit && field('shipping','RMB')}
          {(profit || tool === 'fbe') && field('exchange','RMB')}
          {profit && field('target','%')}
        </div>
      </section>
      {show('commission') && <section>
        <Commission key={values.market} values={values} change={change} expanded={!profit}/>
        <div className="form-grid">{field('commission','%')}{profit && field('ad','%')}</div>
      </section>}
      {dimensions && <section><h2>单件包装</h2>
        <div className="form-grid">{field('length','cm')}{field('width','cm')}{field('height','cm')}
          {show('fbe') && values.autoFbe && field('weight','kg')}</div>
        {result.volume !== null && <p>单件体积 {result.volume.toLocaleString('zh-CN', { maximumFractionDigits: 8 })} m³</p>}
      </section>}
      {show('fbe') && <section><h2>FBE 履约</h2>
        {fee('fbe','autoFbe')}
        {ro && values.autoFbe && <p>{result.band ? result.band.plc + ' · 重量上限 ' + result.band.weightBandG + ' g' : '请检查尺寸与重量，未匹配档位时切换为手动填写。'}</p>}
      </section>}
      {show('storage') && <section><h2>仓储费用</h2>
        <div className="form-grid">
          {ro && values.autoStorage && <>{field('days','天')}<label>计费月份<select value={values.month} onChange={event => change({ month: event.target.value })}>
            {Array.from({ length: 12 }, (_, index) => <option key={index} value={index + 1}>{index + 1} 月 · {index < 9 ? '淡季' : '旺季'}</option>)}
          </select></label></>}
          {!profit && field('count','件')}
        </div>
        {ro && values.autoStorage && !profit && <StorageDates key={values.days + '-' + values.month} change={change}/>}
        {fee('storage','autoStorage')}
        {ro && values.autoStorage && <p>前 30 天免费。超出天数统一按所选月份和最终库龄估算，未跨季分段。</p>}
      </section>}
      {show('genius') && <section>
        <div className="block-title"><h2>Genius 费用</h2><label><input type="checkbox" checked={values.geniusEnabled}
          onChange={event => change({ geniusEnabled: event.target.checked })}/>计入费用</label></div>
        {values.geniusEnabled && fee('genius','autoGenius')}
        <p>按单件订单试算，多件合单请核对实际档位。</p>
      </section>}
      {profit && <section><h2>其他损耗</h2><div className="form-grid">{field('returns','%')}{field('settlement','%')}</div></section>}
    </div>
    <aside className="inspector" aria-live="polite">
      {message && <p role="status">{message}</p>}
      {profit ? <ProfitResults values={values} input={input}/> : <>
        <FeeResults tool={tool} values={values} result={result}/>
        <button className="button button-primary" disabled={!Number.isFinite(result[tool]) ||
          (tool === 'storage' && !(Number.isSafeInteger(+values.count) && +values.count > 0)) ||
          (tool === 'genius' && !(input.priceRon > 0))} onClick={transfer}>带入利润计算器 →</button>
        <p>仅在当前标签页传递，利润按单件计算。</p>
      </>}
    </aside>
  </div></div>;
}
