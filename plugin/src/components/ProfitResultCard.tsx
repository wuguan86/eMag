import { Calculator } from 'lucide-react';
import type { ProfitResult } from '../types';
import { round2 } from '../utils/profit';

const statusLabels = { high: '高利', low: '微利', loss: '亏损' };
const amount = (value: number | null | undefined, unit: string) => value == null ? '—' : `${round2(value).toFixed(2)} ${unit}`;

export function ProfitResultCard({ result }: { result: ProfitResult | null }) {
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
        <span>ROI {amount(result?.roiPercent, '%')}</span>
        <span>盈亏平衡价 {result && result.breakEvenPriceRon === null ? '无可行价' : amount(result?.breakEvenPriceRon, result?.currency ?? 'RON')}</span>
        <span>运费 {amount(result?.shippingRmb, 'RMB')}</span>
      </div>
    </div>
  </div>;
}
