import { useId } from 'react';
import type { GpsrLabelDraft } from '../types';
import { gpsrComplianceOptions } from '../utils/gpsrLabel';
import { Section } from './Fields';

export function GpsrLabelSettings({ draft, onField, sectionId }: {
  draft: GpsrLabelDraft;
  onField: <Key extends keyof GpsrLabelDraft>(key: Key, value: GpsrLabelDraft[Key]) => void;
  sectionId?: string;
}) {
  const sizeId = useId();
  const ceHintId = useId();
  return <Section id={sectionId} title="标签尺寸与安全信息">
    <div className="field"><label htmlFor={sizeId}>打印尺寸</label><select id={sizeId} value={draft.labelSize} onChange={(event) => onField('labelSize', event.target.value as GpsrLabelDraft['labelSize'])}>
      <option value="70x80">70 × 80 mm · 推荐</option><option value="80x80">80 × 80 mm · 方形大标</option>
      <option value="100x100">100 × 100 mm · 外箱大标</option><option value="custom">自定义尺寸</option>
    </select></div>
    {draft.labelSize === 'custom' && <div className="gpsr-two-column">
      <div className="field"><label htmlFor="gpsr-custom-width">宽度</label><div className="input-wrap"><input id="gpsr-custom-width" type="number" min={70} max={5000} value={draft.customWidth} onChange={(event) => onField('customWidth', Number(event.target.value))}/><span>mm</span></div></div>
      <div className="field"><label htmlFor="gpsr-custom-height">高度</label><div className="input-wrap"><input id="gpsr-custom-height" type="number" min={80} max={5000} value={draft.customHeight} onChange={(event) => onField('customHeight', Number(event.target.value))}/><span>mm</span></div></div>
    </div>}
    <fieldset className="gpsr-compliance-options">
      <legend className="field-label">标签固定内容 / 合规标志</legend>
      {gpsrComplianceOptions.map((option) => {
        const { id, label } = option;
        const checked = id === 'choking' ? draft.warningId === 'choking' : draft.icons.includes(id);
        return <div key={id}>
          <label><input type="checkbox" checked={checked} aria-describedby={id === 'ce' ? ceHintId : undefined}
            onChange={(event) => {
              const enabled = event.target.checked;
              if (id === 'choking') onField('warningId', enabled ? 'choking' : 'none');
              else onField('icons', enabled ? [...draft.icons, id] : draft.icons.filter((icon) => icon !== id));
            }}/>{label}</label>
          {'hint' in option && <small id={ceHintId} className="helper">{option.hint}</small>}
        </div>;
      })}
    </fieldset>
  </Section>;
}
