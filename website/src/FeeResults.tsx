import { calculateProfit, findMaximumProcurementRmb } from '../../plugin/src/utils/profit';
import { EasyboxStatus } from './EasyboxStatus';
import { geniusBands } from '../../plugin/src/config/geniusRates';
import { amount, minimumPrice, money, packageSaving, type estimate, type Fees, type FeeTool } from './fees';

type Estimate = ReturnType<typeof estimate>;
type Line = [string, string];

function Breakdown({ rows }: { rows: Line[] }) {
  return <dl>{rows.map(([name, value]) => {
    const rowClass = name === '= 预估净利润' ? 'breakdown-total'
      : name === '不含税售价' ? 'breakdown-income-end'
        : name.startsWith('退货损耗') ? 'breakdown-cost-end' : undefined;
    const moneyPair = value.match(/^([−+]?[d.]+) RMB · ([−+]?[d.]+) ([A-Z]+)$/);
    const renderedValue = moneyPair
      ? <span className="money-pair"><span>{moneyPair[1]} RMB</span><span>{moneyPair[2]} {moneyPair[3]}</span></span>
      : value;
    return <div className={rowClass} key={name}><dt>{name}{name === '投资回报率' && <span className="roi-help" tabIndex={0} aria-label="ROI 计算公式" title="ROI = 预估净利润 ÷（商品采购成本 + 单件头程 + FBE 履约费 + 仓储费 + Genius 费用）× 100%">?</span>}</dt><dd>{renderedValue}</dd></div>;
  })}</dl>;
}

function exportRows(rows: Line[]) {
  const csv = rows.map(row => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'eMAG-profit.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ProfitResults({ values, input }: { values: Fees; input: Estimate['input'] }) {
  const result = calculateProfit(input);
  if (!result) return <><h2>等待补全费用</h2><p>请检查红框字段、自动计费档位和汇率。售价和汇率须大于零，各项费率须在 0–100% 之间。</p></>;
  const target = amount(values.target, 100);
  const maxCost = findMaximumProcurementRmb(input, target / 100);
  const local = (value: number | null) => money(value !== null && Math.abs(value) < 0.005 ? 0 : value, input.currency);
  const rmb = (value: number | null) => money(value !== null && Math.abs(value) < 0.005 ? 0 : value, 'RMB');
  const lineAmount = (valueRon: number, negative = true) => {
    const rmbValue = Math.abs(valueRon * input.exchangeRate) < 0.005 ? 0 : Math.abs(valueRon * input.exchangeRate);
    const ronValue = Math.abs(valueRon) < 0.005 ? 0 : Math.abs(valueRon);
    const sign = rmbValue === 0 && ronValue === 0 ? '' : negative ? '−' : '+';
    return `${sign}${rmbValue.toFixed(2)} RMB · ${sign}${ronValue.toFixed(2)} ${input.currency}`;
  };
  const status = result.netProfitRmb < 0 ? '亏损' : result.marginPercent < 5 ? '微利' : result.marginPercent < 20 ? '健康' : '高利';
  const metrics: Line[] = [
    ['含税净利率', money(result.marginPercent, '%')], ['投资回报率', money(result.roiPercent, '%')],
    ['保本售价', local(minimumPrice(input, values.autoGenius, 0))],
    ['目标净利率', money(target, '%')],
    ['最低目标售价', local(minimumPrice(input, values.autoGenius, target))],
    ['最高采购价', rmb(maxCost)],
  ];
  const costs: Line[] = [
    ['含税售价', lineAmount(input.priceRon, false)], [`VAT 税额（${(input.vatRate * 100).toFixed(2).replace(/\.00$/, '')}%）`, lineAmount(result.vatRon)],
    ['不含税售价', lineAmount(input.priceRon / (1 + input.vatRate), false)],
    ['商品采购成本', lineAmount(input.procurementRmb / input.exchangeRate)], ['单件头程', lineAmount(result.shippingRmb / input.exchangeRate)],
    ['FBE 履约费', lineAmount(result.localFeeRon)], [`仓储费（${values.days} 天 · ${Number(values.month) <= 9 ? '淡季' : '旺季'}）`, lineAmount(result.storageFeeRon)],
    [`平台佣金（${values.commission}%）`, lineAmount(result.commissionRon)], [`广告费（${values.ad}%）`, lineAmount(result.adFeeRon)],
    ['Genius 费用', lineAmount(result.geniusFeeRon)], [`结汇损耗（${values.settlement}%）`, lineAmount(result.settlementLossRmb / input.exchangeRate)],
    [`退货损耗（${values.returns}%）`, lineAmount(result.returnLossRmb / input.exchangeRate)],
    ['= 预估净利润', `${result.netProfitRmb >= 0 ? '+' : '−'}${Math.abs(result.netProfitRmb) < 0.005 ? '0.00' : Math.abs(result.netProfitRmb).toFixed(2)} RMB · ${result.netProfitRon >= 0 ? '+' : '−'}${Math.abs(result.netProfitRon) < 0.005 ? '0.00' : Math.abs(result.netProfitRon).toFixed(2)} ${input.currency}`],
  ];
  const portions = [
    { label: '采购及头程', cost: input.procurementRmb + result.shippingRmb, color: '#2059df' },
    { label: 'VAT 与佣金', cost: (result.vatRon + result.commissionRon) * input.exchangeRate, color: '#c49a42' },
    { label: '履约与仓储', cost: (result.localFeeRon + result.storageFeeRon) * input.exchangeRate, color: '#1b978c' },
    { label: '广告及 Genius', cost: (result.adFeeRon + result.geniusFeeRon) * input.exchangeRate, color: '#e9a03b' },
    { label: '退货及结汇', cost: result.returnLossRmb + result.settlementLossRmb, color: '#a39adb' },
  ];
  const total = portions.reduce((sum, item) => sum + item.cost, 0);
  let progress = 0;
  const stops = total > 0 ? portions.map(item => {
    const start = progress;
    progress += item.cost / total * 100;
    return item.color + ' ' + start + '% ' + progress + '%';
  }) : [];
  return <>
    <h2>预计单件净利润</h2>
    <strong className={result.netProfitRmb < 0 ? 'total loss' : 'total'}>¥ {Math.abs(result.netProfitRmb) < 0.005 ? '0.00' : result.netProfitRmb.toFixed(2)} <span className={`profit-status ${result.netProfitRmb < 0 ? 'loss' : ''}`}>{status}</span></strong>
    <p>折合 {local(result.netProfitRon)} · 1 {input.currency} = {input.exchangeRate} RMB</p>
    <Breakdown rows={metrics}/>
    {maxCost === null && <p>{Number.isFinite(target) ? '当前售价下无法达到目标净利率。' : '请输入 0–100% 的目标净利率。'}</p>}
    {values.autoGenius && values.geniusEnabled && <p>反推售价已考虑 Genius 分档，跨档涨价后利润可能下降。</p>}
    <section className="profit-details"><h3>收支明细与成本占比</h3>
      {total > 0 && <><p>成本占比（总成本 ¥{total.toFixed(2)}，不含利润）</p><div className="cost-share">
        <div className="cost-ring" aria-hidden="true" style={{ background: 'conic-gradient(' + stops.join(',') + ')' }}/>
        <div>{portions.map(item => <div key={item.label}>
          <i style={{ background: item.color }}/>{item.label}<b>{(item.cost / total * 100).toFixed(1)}%</b>
        </div>)}</div>
      </div></>}
      <Breakdown rows={costs}/>
    </section>
    <button className="button button-primary" onClick={() => exportRows([['站点', values.market], ['汇率', String(input.exchangeRate)],
      ...metrics, ...costs])}>导出明细 CSV</button>
  </>;
}

export function FeeResults({ tool, values, result, onClearCategory }: {
  tool: Exclude<FeeTool, 'profit'>; values: Fees; result: Estimate; onClearCategory: () => void;
}) {
  const { currency, band, input, storageAt } = result;
  const local = (value: number) => money(value, currency);
  const count = amount(values.count);
  const days = amount(values.days);
  const next = geniusBands.find(entry => entry.minimum > input.priceRon);
  const validCount = Number.isSafeInteger(count) && count > 0;
  const fee = result[tool];
  const saving = tool === 'fbe' && band && values.autoFbe ? packageSaving(values, fee) : null;
  return <>
    <h2>{{ commission: '预计单件佣金', fbe: 'FBE 履约费', storage: '预计单件仓储费', genius: '单件 Genius 费用' }[tool]}</h2>
    <strong className="total">{local(fee)}</strong>
    {!Number.isFinite(fee) && <p>请补全输入或按合同手动填写。</p>}
    {tool === 'commission' && <>
      <p className="commission-source">
        {values.category ? '已选：' + values.category.split(' · #')[0] : '手动费率'} · {values.commission || '—'}%
        {values.category && <button className="link" onClick={onClearCategory}>清除</button>}
      </p>
      <p>按不含税售价计提</p>
      <Breakdown rows={[[ '不含税售价', local(input.priceRon / (1 + input.vatRate)) ], ['扣佣后金额', local(input.priceRon / (1 + input.vatRate) - fee)]]}/>
    </>}
    {tool === 'fbe' && <>
      {saving && <p className="saving">若包装{saving.side}可减至 {saving.size} cm，其他条件不变时可进入 {saving.plc}，每件预计节省 {local(saving.savings)}。请先确认防护要求。</p>}
      <p>折合 {input.exchangeRate > 0 ? money(fee * input.exchangeRate, 'RMB') : '—'}</p>
      <p className="commission-source">{values.market === 'RO' && values.autoFbe
        ? `自动估算 · ${band?.plc ?? '未匹配档位'}`
        : `手动费率 · ${Number.isFinite(fee) ? fee.toFixed(2) : '—'} ${currency}`}</p>
      <EasyboxStatus values={values}/>
      {band && values.market === 'RO' && <><Breakdown rows={[
        ['尺寸档位', band.plc], ['当前重量 / 上限', `${Number((amount(values.weight) * 1000).toPrecision(12))} g / ${band.weightBandG} g`],
        ['取回费', local(band.removalFeeRon)], ['销毁费', local(band.disposalFeeRon)],
      ]}/><p>取回费和销毁费仅供参考，不计入{values.autoFbe ? ' FBE 履约费' : '手动履约费'}。</p></>}
    </>}
    {tool === 'storage' && <>
      <p>整批合计 {validCount ? local(fee * count) : '—'}</p>
      {values.autoStorage && <><p>计费天数 {Number.isInteger(days) ? Math.max(0, days - 30) : '—'} 天</p>
        <table><thead><tr><th>库龄</th><th>单件 RON</th><th>整批 RON</th></tr></thead>
          <tbody>{[30,60,90,180,365].map(age => <tr key={age}><td>{age} 天</td><td>{money(storageAt(age),'')}</td>
            <td>{validCount ? money(storageAt(age) * count,'') : '—'}</td></tr>)}</tbody></table></>}
    </>}
    {tool === 'genius' && <>
      <p>关闭费用为 {local(0)}。开启后按所选计费方式扣减。</p>
      {values.market === 'RO' && <>
        <Breakdown rows={geniusBands.map((band, index) => [
          band.minimum + (geniusBands[index+1] ? ' 至不足 ' + geniusBands[index+1].minimum : ' 及以上') + ' RON', local(band.fee),
        ])}/>
        {next && input.priceRon > 0 && <p>再提高 {local(next.minimum - input.priceRon)} 将进入下一档，参考费为 {local(next.fee)}。</p>}
      </>}
    </>}
  </>;
}
