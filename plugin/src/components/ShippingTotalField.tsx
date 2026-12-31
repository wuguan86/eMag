import { NumberField } from './Fields';

// 运单总量允许单独覆盖，清空后继续跟随商品规格和件数。
export function ShippingTotalField({ mode, estimate, manual, onCommit, onValidity }: {
  mode: 'weight' | 'volume';
  estimate: number | null;
  manual: number | null;
  onCommit: (value: number | null) => void;
  onValidity: (valid: boolean) => void;
}) {
  const byWeight = mode === 'weight';
  const automatic = manual === null && estimate !== null;
  return <div className="shipping-total">
    <NumberField key={automatic ? 'auto' : 'manual'} label={byWeight ? '计费总重' : '计费总体积'}
      value={manual ?? estimate} suffix={byWeight ? 'kg' : 'm³'} positive={byWeight} allowEmpty
      onCommit={(value) => { if (!automatic || value !== estimate) onCommit(value); }} onValidity={onValidity}/>
    {automatic ? <span>自动</span> : estimate !== null &&
      <button type="button" className="text-button" onClick={() => { onCommit(null); onValidity(true); }}>恢复自动</button>}
  </div>;
}
