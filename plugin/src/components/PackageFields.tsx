import type { ProfitSettings } from '../types';
import { NumberField } from './Fields';
import type { usePackageMeasurements } from './usePackageMeasurements';

type Measurements = ReturnType<typeof usePackageMeasurements>;
const compartmentLabels = { small: '小格', medium: '中格', large: '大格' };

export function PackageFields({ measurements, productCount, setProductCount, validity }: {
  measurements: Measurements;
  productCount: number;
  setProductCount: (value: number) => void;
  validity: (key: string) => (valid: boolean) => void;
}) {
  const { actualWeightKg, setActualWeightKg, dimensions, volumeM3 } = measurements;
  return <div className="package-fields">
    <div className="form-grid">
      <NumberField label="商品个数" value={productCount} suffix="件" positive integer
        onCommit={(value) => { if (value !== null) setProductCount(value); }} onValidity={validity('quantity')}/>
      <NumberField label="单件重量" value={actualWeightKg} suffix="kg" positive allowEmpty
        onCommit={setActualWeightKg} onValidity={validity('unitWeight')}/>
    </div>
    <fieldset className="package-dimensions">
      <legend>商品包装尺寸 <span className="muted">· 选填</span>
        {volumeM3 !== null && <span>单件体积 {Number(volumeM3.toPrecision(12))} m³</span>}
      </legend>
      <div>
        {dimensions.map(({ key, label, value, onCommit }) => <NumberField key={key} label={label} suffix="cm" positive allowEmpty
          value={value} onCommit={onCommit} onValidity={validity(key)}/>)}
      </div>
    </fieldset>
  </div>;
}

export function FulfillmentEstimate({ measurements, market }: {
  measurements: Measurements;
  market: ProfitSettings['market'];
}) {
  const { fit, fbeMatch, volumeM3, weightKg } = measurements;
  return <>
    <div className="field" role="status">
      <label>Easybox 自提柜</label>
      <div className="easybox-status">
        {fit === 'oversize' ? <span className="badge red">超出规格或限重</span>
          : fit === 'incomplete' ? '待补充重量和尺寸'
            : <span className="badge green">可进 Easybox（{compartmentLabels[fit]}）</span>}
      </div>
    </div>
    {fit === 'oversize' && <p className="fulfillment-warning field-error" role="status">超出 Easybox 最大规格或限重（20 kg），将失去约 54%～60% 自提柜买家及 Genius 自提资格</p>}
    <div className="fulfillment-note" role="status">
      {market !== 'RO' ? '当前站点 FBE 费率未核实，请手动填写费用'
        : fbeMatch ? <><span>FBE 参考 {fbeMatch.orderFeeRon} RON · {fbeMatch.plc} / {fbeMatch.weightBandG} g 档</span>{' · '}
          <small title={`取回费 ${fbeMatch.removalFeeRon} RON，销毁费 ${fbeMatch.disposalFeeRon} RON`}>取回 {fbeMatch.removalFeeRon} RON · 销毁 {fbeMatch.disposalFeeRon} RON</small></>
        : volumeM3 !== null && weightKg !== null ? '未匹配 PLC-1～9 档位，请手动填写 FBE 履约费' : '填入单件重量和三边尺寸后自动测算 FBE 履约费'}
    </div>
  </>;
}
