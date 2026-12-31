import type { ReactNode } from 'react';
import { checkEasyboxFit } from '../../plugin/src/utils/easybox';
import { amount, money, type Change, type estimate, type estimateShipping, type Fees, type Shipping } from './fees';

type Estimate = ReturnType<typeof estimate>;
type FeeProps = { values: Fees; change: Change; result: Estimate };
const feeFields = {
  fbe: { label: 'FBE 履约费', mode: 'autoFbe' },
  storage: { label: '预计仓储费', mode: 'autoStorage' },
  genius: { label: 'Genius 费用', mode: 'autoGenius' },
} as const;

function EditableEstimate({ label, unit, value, onChange, automatic, restore, positive = false }: {
  label: string; unit: string; value: string; onChange: (value: string) => void;
  automatic?: boolean; restore?: () => void; positive?: boolean;
}) {
  const invalid = !Number.isFinite(amount(value)) || (positive && Number(value) === 0);
  return <div className="estimate-field">
    <label>{label}
      <span className="number-box"><input type="number" aria-label={label} aria-invalid={invalid}
        min={positive ? 0.000001 : 0} step="any" required value={value}
        onChange={event => onChange(event.target.value)}
        onBlur={event => { if (!event.target.value && !event.target.validity.badInput) restore?.(); }}/>
        {unit}</span>
    </label>
    {automatic ? <span className="estimate-state">自动</span> : restore &&
      <button type="button" className="link estimate-state" onClick={restore}>恢复自动</button>}
  </div>;
}

export function EditableFee({ name, values, change, result }: FeeProps & { name: keyof typeof feeFields }) {
  const { label, mode } = feeFields[name];
  const automatic = values.market === 'RO' && values[mode];
  const available = Number.isFinite(result[name]);
  return <EditableEstimate label={label} unit={result.currency} automatic={automatic && available}
    value={automatic ? available ? String(result[name]) : '' : values[name]}
    onChange={value => change({ [name]: value, [mode]: false })}
    restore={values.market === 'RO' && !automatic ? () => change({ [mode]: true, [name]: '' }) : undefined}/>;
}

export function ProfitLogistics({ values, change, result, shipping, freight, updateShipping, field }: FeeProps & {
  shipping: Shipping;
  freight: ReturnType<typeof estimateShipping>;
  updateShipping: (patch: Partial<Shipping>) => void;
  field: (key: 'count' | 'weight' | 'length' | 'width' | 'height' | 'days' | 'shipping', unit: string) => ReactNode;
}) {
  const { mode } = shipping;
  const byWeight = mode === 'weight';
  const fit = checkEasyboxFit(amount(values.length) * 10, amount(values.width) * 10, amount(values.height) * 10, amount(values.weight));
  const { volume, band } = result;
  const ro = values.market === 'RO';
  const automatic = Number.isFinite(freight.estimated);
  return <>
    <section className="module-section package-section">
      <div className="block-title"><h2>商品与包装</h2>
        {volume !== null && <span className="package-volume">单件体积 {Number(volume.toPrecision(12))} m³</span>}
      </div>
      <div className="form-grid">{field('count','件')}{field('weight','kg')}</div>
      <div className="form-grid package-sides">{field('length','cm')}{field('width','cm')}{field('height','cm')}</div>
    </section>
    <section className="module-section shipping-section">
      <h2>模块 ① 头程费用</h2>
      <div className="form-grid">
        <label>头程计费<select aria-label="头程计费" value={mode} onChange={event => updateShipping({ mode: event.target.value as Shipping['mode'] })}>
          <option value="weight">按重量</option><option value="volume">按体积</option><option value="fixed">一口价</option>
        </select></label>
        {mode === 'fixed' ? field('shipping','RMB') : <>
          <EditableEstimate label={byWeight ? '计费总重' : '计费总体积'} unit={byWeight ? 'kg' : 'm³'} positive={byWeight}
            value={freight.manual ?? (automatic ? String(freight.estimated) : '')}
            automatic={automatic && freight.manual === null} onChange={value => updateShipping({ [mode]: value })}
            restore={freight.manual !== null ? () => updateShipping({ [mode]: null }) : undefined}/>
          <EditableEstimate label={byWeight ? '每公斤运费' : '每立方米运费'} unit={byWeight ? 'RMB/kg' : 'RMB/m³'}
            value={byWeight ? shipping.perKg : shipping.perM3}
            onChange={value => updateShipping({ [byWeight ? 'perKg' : 'perM3']: value })}/>
        </>}
        <label className={mode === 'fixed' ? 'wide fixed-freight' : undefined}>单件头程<output>{money(freight.single, 'RMB')}</output></label>
      </div>
    </section>
    <section className="module-section fulfillment-section">
      <h2>模块 ② 尾程费用</h2>
      <div className="form-grid">
        <EditableFee name="fbe" values={values} change={change} result={result}/>
        <div className="locker-fit">Easybox 自提柜
          <div><span className={fit === 'oversize' ? 'oversize' : fit === 'incomplete' ? '' : 'fits'}>
            {fit === 'incomplete' ? '待补充重量和尺寸' : fit === 'oversize' ? '超出规格或 20 kg 限重'
              : `可进 Easybox（${fit === 'small' ? '小格' : fit === 'medium' ? '中格' : '大格'}）`}
          </span></div>
        </div>
      </div>
      <p>{!ro ? '当前站点 FBE 费率未核实，请按合同填写。'
        : band ? `FBE 参考 ${band.orderFeeRon} RON · ${band.plc} / ${band.weightBandG} g 档 · 取回 ${band.removalFeeRon} RON · 销毁 ${band.disposalFeeRon} RON`
        : !volume || !(amount(values.weight) > 0) ? '填入单件重量和三边尺寸后自动测算 FBE 履约费。' : '未匹配 PLC-1～9 档位，请手动填写 FBE 履约费。'}</p>
    </section>
    <section className="module-section storage-section">
      <h2>模块 ③ 仓库管理</h2>
      <div className="form-grid">
        <label>仓储季节<select aria-label="仓储季节" value={Number(values.month) <= 9 ? '1' : '10'} onChange={event => change({ month: event.target.value })}>
          <option value="1">淡季（1–9 月）</option><option value="10">旺季（10–12 月）</option>
        </select></label>
        {field('days','天')}
        <div className="wide"><EditableFee name="storage" values={values} change={change} result={result}/></div>
      </div>
      <p>{ro ? '每批入仓前 30 天免仓储费，超出部分按季节和库龄估算。' : '该站点仓储费率未核实，请按合同填写。'}</p>
    </section>
  </>;
}
