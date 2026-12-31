import { initialFees, openProfit } from './fees';
import { useState } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { calculateProfit, defaultProfitSettings, findMaximumProcurementRmb, round2 } from '../../plugin/src/utils/profit';
import { marketCurrencies, marketVatRates } from '../../plugin/src/utils/emagMarket';

type Market = keyof typeof marketVatRates;
const defaultLossRates = { returnLossRate: '5', settlementLossRate: String(round2(defaultProfitSettings.settlementLossRate * 100)) };
const examples = {
  RO: { price: '89.99', procurement: '28', shipping: '12', delivery: '15', commission: '16', vat: '21', exchange: '1.58', ...defaultLossRates },
  BG: { price: '', procurement: '', shipping: '12', delivery: '', commission: '', vat: '20', exchange: '', ...defaultLossRates },
  HU: { price: '', procurement: '', shipping: '12', delivery: '', commission: '', vat: '27', exchange: '', ...defaultLossRates },
};
const fields = [
  ['procurement', '采购成本', 'RMB'], ['shipping', '单件头程', 'RMB'],
  ['delivery', '履约及本地费用（手动）', 'currency'], ['commission', '佣金率（按不含税售价）', '%'],
  ['vat', 'VAT 税率（参考）', '%'], ['exchange', '汇率', 'RMB'],
  ['returnLossRate', '退货损耗率', '%'], ['settlementLossRate', '结汇损耗率', '%'],
] as const;
const percentFormat = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 10 });

function parseValues(values: typeof examples.RO, market: Market) {
  if (Object.values(values).some((value) => value.trim() === '')) return null;
  const parsed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)]));
  if (Object.values(parsed).some((value) => !Number.isFinite(value) || value < 0)
    || parsed.price <= 0 || parsed.exchange <= 0 || fields.some(([key, , unit]) => unit === '%' && parsed[key] > 100)) return null;
  return {
    ...defaultProfitSettings,
    market,
    currency: marketCurrencies[market],
    priceRon: parsed.price,
    procurementRmb: parsed.procurement,
    shippingRmb: parsed.shipping,
    localFeeRon: parsed.delivery,
    commissionRate: parsed.commission / 100,
    vatRate: parsed.vat / 100,
    exchangeRate: parsed.exchange,
    adRate: 0,
    geniusEnabled: false,
    storageFeeRon: 0,
    returnLossRate: parsed.returnLossRate / 100,
    settlementLossRate: parsed.settlementLossRate / 100,
  };
}

export function ProfitMethod() {
  const example = examples.RO;
  const input = parseValues(example, 'RO');
  const result = input && calculateProfit(input);
  return <section className="profit-method" aria-labelledby="profit-method-title">
    <h3 id="profit-method-title">利润公式与试算示例</h3>
    <p>不含税售价 = 含税售价 ÷（1 + VAT 税率）。当地净回款 = 不含税售价 ×（1 − 佣金率）− 本地履约费。</p>
    <p>人民币净利润 =（当地净回款 − 结汇损耗 − 退货损耗）× 汇率 − 采购成本 − 单件头程。结汇损耗按正的当地净回款计算，退货损耗按含税售价计算。含税净利率 = 人民币净利润 ÷ 折合人民币的含税售价。</p>
    {result && <p>罗马尼亚站示例：含税售价 {example.price} RON，采购 ¥{example.procurement}，头程 ¥{example.shipping}，本地履约费 {example.delivery} RON。按上方默认费率和汇率，预计净利润 ¥{round2(result.netProfitRmb).toFixed(2)}，含税净利率 {round2(result.marginPercent).toFixed(2)}%。</p>}
  </section>;
}

function Result({ input, installUrl, onReset, onContinue }: { onContinue: (target: string) => void; input: ReturnType<typeof parseValues>; installUrl: string; onReset: () => void }) {
  const [targetMargin, setTargetMargin] = useState('20');
  const result = input ? calculateProfit(input) : null;
  const maximumProcurement = input && result && targetMargin.trim() && Number.isFinite(Number(targetMargin))
    ? findMaximumProcurementRmb(input, Number(targetMargin) / 100) : null;

  return <div className="result">
    <button className="link" type="button" onClick={onReset}><RotateCcw size={15}/> 重置</button>
    <div aria-live="polite">
      <b>人民币预估净利润</b>
      {result && input ? <>
        <strong className={result.netProfitRmb < 0 ? 'loss' : ''}>¥ {round2(result.netProfitRmb).toFixed(2)}</strong>
        <div>含税净利率 {round2(result.marginPercent).toFixed(2)}% · 折合 {round2(result.netProfitRon).toFixed(2)} {result.currency}</div>
        <label className="target-margin">目标含税净利率
          <span><input type="number" inputMode="decimal" min="0" max="100" step="0.1" value={targetMargin} onChange={(event) => setTargetMargin(event.target.value)}/>%</span>
        </label>
        <p>{maximumProcurement === null ? '按当前售价与费用无法达到该目标净利率。' : `最高采购价 ¥ ${maximumProcurement.toFixed(2)}，按分向下取整后验证。`}</p>
        <details className="calculator-breakdown">
          <summary>费用明细与试算假设 <span className="breakdown-arrow" aria-hidden="true"/></summary>
          <div className="calculator-breakdown-content">
            <p>含税售价 {input.priceRon.toFixed(2)} {result.currency}</p>
            <p>VAT {percentFormat.format(input.vatRate)} · 佣金 {percentFormat.format(input.commissionRate)} · 头程 ¥ {input.shippingRmb.toFixed(2)}</p>
            <p>本地履约费 {input.localFeeRon.toFixed(2)} {result.currency} · 退货损耗 {percentFormat.format(input.returnLossRate)} · 结汇损耗 {percentFormat.format(input.settlementLossRate)}</p>
            <p>费用为手动输入或示例，佣金与履约费适用范围未核实时请按合同核对。</p>
            <p>未计入：广告费 / Genius / 仓储费（可在完整版调整）</p>
          </div>
        </details>
      </> : <p>请填写所有费用、费率和汇率。售价与汇率需大于零，比例须在 0–100% 之间。</p>}
    </div>
    <p>所有输入仅在本机计算，不写入网址或统计事件。VAT、汇率和费用请按当前业务核对。</p>
    <button className="button button-primary" onClick={() => onContinue(targetMargin)}>带入完整版利润计算器 →</button>
    <p><a className="install-shortcut" href={installUrl}>安装插件，自动带入商品页售价和类目 <ArrowUpRight size={16}/></a></p>
  </div>;
}

export function Calculator({ installUrl }: { installUrl: string }) {
  const [market, setMarket] = useState<Market>('RO');
  const [values, setValues] = useState(examples.RO);
  function continueCalculation(target: string) {
    // 快速试算的履约金额已经包含本地费用，带入时避免再扣一次仓储和 Genius。
    const { delivery, returnLossRate, settlementLossRate, ...base } = values;
    try {
      openProfit({ ...initialFees(market), ...base, target, returns: returnLossRate, settlement: settlementLossRate,
        month: String(new Date().getMonth() + 1), autoFbe: false, fbe: delivery, autoStorage: false, storage: '0', geniusEnabled: false });
    } catch { window.alert('无法临时保存参数，请打开完整版手动填写。'); }
  }
  function changeMarket(next: Market) {
    setMarket(next);
    setValues({ ...examples[next], vat: String(round2(marketVatRates[next] * 100)) });
  }
  const input = parseValues(values, market);
  const currency = marketCurrencies[market];
  const price = <label>当地含税售价（{currency}）<span><input aria-label={`当地含税售价 ${currency}`} required type="number" inputMode="decimal" min="0.000001" step="any" value={values.price} onChange={(event) => setValues({ ...values, price: event.target.value })}/>{currency}</span></label>;
  return <section id="calculator" className="calculator">
    <div className="section-wrap">
      <p className="eyebrow">在线体验</p>
      <h2>eMAG 利润计算器</h2>
      <a className="link" href="/tools/profit-calculator/">打开完整版，自动估算履约、仓储与 Genius 费用 →</a>
      <div className="calculation">
        <div><div className="fields">
          <label>eMAG 站点<select value={market} onChange={(event) => changeMarket(event.target.value as Market)}>
            <option value="RO">罗马尼亚 RO · RON</option><option value="BG">保加利亚 BG · EUR</option><option value="HU">匈牙利 HU · HUF</option>
          </select></label>
          {price}
          {fields.map(([key, label, unit]) => {
            const suffix = unit === 'currency' ? currency : unit;
            const fieldLabel = key === 'exchange' ? `汇率（1 ${currency} = ? RMB）`
              : key === 'commission' && market !== 'RO' ? '站点佣金率（按不含税售价，手动核对）' : label;
            return <label key={key}>{fieldLabel}<span><input aria-label={fieldLabel} required type="number" inputMode="decimal" min="0" max={unit === '%' ? 100 : undefined} step="any" value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })}/>{suffix}</span></label>;
          })}
        </div><p>采购与头程使用人民币，销售收入按当地含税金额录入。BG 页面金额使用 EUR，历史 BGN 报价需独立识别，不自动换算。佣金与 FBE 费率请按对应站点合同核对。</p></div>
        <Result key={market} onContinue={continueCalculation} input={input} installUrl={installUrl} onReset={() => setValues(examples[market])}/>
      </div>
      <ProfitMethod/>
    </div>
  </section>;
}
