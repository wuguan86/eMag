import { Calculator } from 'lucide-react';
import type { ProfitResult } from '../types';

const statusLabels = { high: '高利', low: '微利', loss: '亏损' };
const amount = (value: number | null | undefined, unit: string) => value == null ? '—' : `${value.toFixed(2)} ${unit}`;

export function ProfitResultCard({ result }: { result: ProfitResult | null }) {
  return <div className="profit-sticky">
    <div className={`profit-result ${result?.status ?? 'pending'}`} aria-live="polite">
      <div className="result-top"><span><Calculator size={15}/>预估净利润</span><span className="badge">{result ? statusLabels[result.status] : '待完善'}</span></div>
      <div className="result-value">
        <span>{result?.netProfitRmb.toFixed(2) ?? '—'} <small>RMB</small></span>
        <span className="profit-ron">{amount(result?.netProfitRon, 'RON')}</span>
      </div>
      <div className="profit-metrics">
        <span>毛利率 {amount(result?.grossMarginPercent, '%')}</span>
        <span>净利率 {amount(result?.marginPercent, '%')}</span>
        <span>ROI {amount(result?.roiPercent, '%')}</span>
        <span>盈亏平衡价 {result && result.breakEvenPriceRon === null ? '无可行价' : amount(result?.breakEvenPriceRon, 'RON')}</span>
        <span>运费 {amount(result?.shippingRmb, 'RMB')}</span>
      </div>
    </div>
  </div>;
}
