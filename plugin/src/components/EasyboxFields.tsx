import { useEffect, useMemo, useState } from 'react';
import { isNullableNonnegative, useLocalValue } from '../storage/hooks';
import { packageDimensionKey } from '../storage/packageDimensions';
import { checkEasyboxFit } from '../utils/easybox';
import { NumberField } from './Fields';
import { findFbeOrderMatch, volumeM3FromDimensions } from '../config/fbeRates';

const compartmentLabels = { small: '小格', medium: '中格', large: '大格' };
const toMillimeters = (centimeters: number | null) => centimeters === null ? null : centimeters * 10;

export function EasyboxFields({ productId, weightKg, market = 'RO', onFbeEstimate, onVolumeEstimate }: {
  productId: string;
  market?: 'RO' | 'HU' | 'BG';
  weightKg: number | null;
  onFbeEstimate: (fee: number | null) => void;
  onVolumeEstimate: (volumeM3: number | null) => void;
}) {
  const [length, setLength] = useLocalValue<number | null>(packageDimensionKey(productId, 'length'), null, isNullableNonnegative);
  const [width, setWidth] = useLocalValue<number | null>(packageDimensionKey(productId, 'width'), null, isNullableNonnegative);
  const [height, setHeight] = useLocalValue<number | null>(packageDimensionKey(productId, 'height'), null, isNullableNonnegative);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const dimensions = [
    { key: 'length', label: '长', value: length, onCommit: setLength },
    { key: 'width', label: '宽', value: width, onCommit: setWidth },
    { key: 'height', label: '高', value: height, onCommit: setHeight },
  ];
  const fit = checkEasyboxFit(
    invalid.length ? null : toMillimeters(length),
    invalid.width ? null : toMillimeters(width),
    invalid.height ? null : toMillimeters(height),
    weightKg,
  );
  const fbeMatch = useMemo(() => findFbeOrderMatch(length, width, height, weightKg), [length, width, height, weightKg]);
  const volumeM3 = useMemo(() => volumeM3FromDimensions(length, width, height), [length, width, height]);
  const packageInputComplete = !Object.values(invalid).some(Boolean)
    && [length, width, height, weightKg].every((value) => value !== null && Number.isFinite(value) && value > 0);
  useEffect(() => {
    onFbeEstimate(market === 'RO' ? fbeMatch?.orderFeeRon ?? null : null);
    onVolumeEstimate(volumeM3);
  }, [fbeMatch, volumeM3, market, onFbeEstimate, onVolumeEstimate]);
  return <fieldset className="easybox-fields">
    <legend>商品包装尺寸 <span className="muted">· 选填</span></legend>
    <div className="easybox-dimensions">
      {dimensions.map(({ key, label, value, onCommit }) => <NumberField key={key} label={label} suffix="cm" positive allowEmpty
        value={value} onCommit={onCommit} onValidity={(valid) => setInvalid((current) => ({ ...current, [key]: !valid }))}/>)}
    </div>
    <div role="status">
      {fit === 'oversize' ? <span className="badge red">⚠️ 超出 Easybox 最大规格或限重（20 kg），将失去约 54%～60% 自提柜买家及 Genius 自提资格</span>
        : fit === 'incomplete' ? <p className="helper">填写三边和上方的单件重量后，可判断能否放入自提柜。</p>
          : <span className="badge green">✅ 可进 Easybox（{compartmentLabels[fit]}）</span>}
    </div>
    <p className="helper fbe-estimate-note" role="status">
      {market !== 'RO' ? '当前站点 FBE 费率未核实，请手动填写费用'
        : packageInputComplete && fbeMatch ? <><span>FBE 参考 {fbeMatch.orderFeeRon} RON · {fbeMatch.plc} / {fbeMatch.weightBandG} g 档</span>{' · '}
        <small title={`取回费 ${fbeMatch.removalFeeRon} RON，销毁费 ${fbeMatch.disposalFeeRon} RON`}>取回 {fbeMatch.removalFeeRon} RON · 销毁 {fbeMatch.disposalFeeRon} RON</small></>
        : packageInputComplete ? '未匹配 PLC-1～9 档位，请手动填写 FBE 履约费' : '填入单件重量和三边尺寸后自动测算 FBE 履约费'}
    </p>
  </fieldset>;
}
