import { ArrowDown, Calculator } from 'lucide-react';
import type { ProfitResult } from '../types';
import { round2 } from '../utils/profit';

const statusLabels = { high: '高利', low: '微利', loss: '亏损' };
const amount = (value: number | null | undefined, unit: string) => value == null ? '—' : `${round2(value).toFixed(2)} ${unit}`;

export function ProfitResultCard({ result, onShowBreakdown }: { result: ProfitResult | null; onShowBreakdown: () => void }) {
  return <div className="profit-sticky">
    <div className={`profit-result ${result?.status ?? 'pending'}`} aria-live="polite">
      <div className="result-top"><span><Calculator size={15}/>预估净利润</span><span className="badge">{result ? statusLabels[result.status] : '待完善'}</span></div>
      <div className="result-value">
        <span>{result ? round2(result.netProfitRmb).toFixed(2) : '—'} <small>RMB</small></span>
        <span className="profit-ron">{amount(result?.netProfitRon, result?.currency ?? 'RON')}</span>
      </div>
      <div className="profit-metrics">
        <span>净利率（含税） {amount(result?.marginPercent, '%')}</span>
        <span>净利率（不含税） {amount(result?.grossMarginPercent, '%')}</span>
        <span>ROI <span className="roi-tooltip" tabIndex={0} title="ROI = 人民币预估净利润 ÷（采购成本 + 单件头程 + FBE 履约费 + 仓储费 + Genius 费用折合人民币）× 100%">?</span> {amount(result?.roiPercent, '%')}</span>
        <span>保本售价 {result && result.breakEvenPriceRon === null ? '无可行价' : amount(result?.breakEvenPriceRon, result?.currency ?? 'RON')}</span>
        <span>头程运费 {amount(result?.shippingRmb, 'RMB')}</span>
        {result && <button className="breakdown-anchor" type="button" onClick={onShowBreakdown}><ArrowDown size={12}/> 明细</button>}
      </div>
    </div>
  </div>;
}
