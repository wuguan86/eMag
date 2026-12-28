import { useState } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { calculateProfit, defaultProfitSettings, round2 } from '../../plugin/src/utils/profit';
import { marketVatRates } from '../../plugin/src/config/commissionRules';

type Market = keyof typeof marketVatRates;
const example = {
  price: '89.99', procurement: '28', shipping: '12', delivery: '5.8',
  commission: '16', vat: '21', exchange: '1.58',
};
const fields = [
  ['price', '含税售价', 'RON'], ['procurement', '采购成本', 'RMB'],
  ['shipping', '单件头程', 'RMB'], ['delivery', 'FBE 配送费', 'RON'],
  ['commission', '平台佣金率', '%'], ['vat', 'VAT 税率', '%'],
  ['exchange', '汇率（1 RON）', 'RMB'],
] as const;

export function Calculator({ installUrl }: { installUrl: string }) {
  const [market, setMarket] = useState<Market>('RO');
  const [values, setValues] = useState(example);
  function changeMarket(next: Market) {
    setMarket(next);
    setValues({ ...values, vat: String(round2(marketVatRates[next] * 100)) });
  }

  // 空字段不能作为零成本参与计算，避免输入过程中显示虚高的利润。
  const valid = Object.values(values).every(Boolean) && Number(values.price) >= 0.000001 && Number(values.exchange) >= 0.000001;
  const result = valid ? calculateProfit({
    ...defaultProfitSettings, market, priceRon: Number(values.price),
    procurementRmb: Number(values.procurement), shippingRmb: Number(values.shipping),
    localFeeRon: Number(values.delivery), exchangeRate: Number(values.exchange),
    vatRate: Number(values.vat) / 100, commissionRate: Number(values.commission) / 100,
    geniusEnabled: false, settlementLossRate: 0.015, returnLossRate: 0.05,
  }) : null;

  return <section id="calculator" className="calculator">
    <div className="section-wrap">
      <p className="eyebrow">在线体验</p>
      <h2>eMAG 利润计算器</h2>
      <div className="calculation">
        <div>
          <div className="fields">
            <label>VAT 参考站点
              <select value={market} onChange={event => changeMarket(event.target.value as Market)}>
                <option value="RO">罗马尼亚 RO</option><option value="BG">保加利亚 BG</option><option value="HU">匈牙利 HU</option>
              </select>
            </label>
            {fields.map(([key, label, unit]) => <label key={key}>{label}
              <span><input required type="number" inputMode="decimal" min={key === 'exchange' || key === 'price' ? 0.000001 : 0}
                max={unit === '%' ? 100 : undefined} step="any" value={values[key]}
                onChange={event => setValues({ ...values, [key]: event.target.value })}/>{unit}</span>
            </label>)}
          </div>
          <p>切换站点仅更新参考税率。请先把售价换算为 RON，并核对实际汇率与费率。</p>
        </div>
        <div className="result">
          <button className="link" onClick={() => { setMarket('RO'); setValues(example); }}><RotateCcw size={15}/> 重置示例</button>
          <div aria-live="polite">
            <b>单件预估净利润</b>
            {result ? <>
              <strong className={result.netProfitRmb < 0 ? 'loss' : ''}>¥ {round2(result.netProfitRmb).toFixed(2)}</strong>
              <div>含税净利率 {round2(result.marginPercent).toFixed(2)}%</div>
            </> : <p>请填完整各项。售价和汇率须大于零，费用不能为负，税率和佣金率应在 0 至 100% 之间。</p>}
          </div>
          <p>已计入 5% 退货损耗和 1.5% 结汇损耗。未计入 Genius、广告和仓储费。仅在本页计算，结果供参考。</p>
          <a className="button button-primary" href={installUrl}>安装插件，在商品页试算 <ArrowUpRight size={18}/></a>
        </div>
      </div>
    </div>
  </section>;
}
