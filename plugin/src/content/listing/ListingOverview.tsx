import { useMemo, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatPagePrice } from '../../utils/productSignals';
import { calculateListingKpis } from './listingData';
import { ListingMarketAnalysis } from './ListingMarketAnalysis';
import type { ListingProduct } from './listingProduct';

const percent = (value: number | null) => value === null ? '—' : (value * 100).toFixed(1) + '%';
const displayAverage = (value: number | null, digits: number) => value?.toFixed(digits) ?? '—';

function Metric({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return <div className="metric"><dt>{label}</dt><dd>{value}</dd>{detail && <dd className="metric-detail">{detail}</dd>}</div>;
}

export function ListingOverview({ products, expanded, onToggle }: {
  products: readonly ListingProduct[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const kpis = useMemo(() => calculateListingKpis(products), [products]);
  return <section className="overview" aria-labelledby="market-overview">
    <div className="overview-heading">
      <h3 id="market-overview">市场概览</h3>
      {expanded && <small>销量及占比基于当前页商品评论数估算</small>}
      <button type="button" className="analysis-toggle" aria-expanded={expanded} aria-controls="market-analysis" onClick={onToggle}>
        {expanded ? '收起分析' : '展开分析'}<ChevronDown size={14} aria-hidden="true"/>
      </button>
    </div>
    <div id="market-analysis" hidden={!expanded}>
      <dl className="metrics">
        <Metric label="本页商品" value={kpis.total + ' 款'} detail={'Promovat ' + kpis.promoted + ' 款'}/>
        <Metric label="平均售价 / 价格区间" value={kpis.prices.length ? kpis.prices.map(({ currency, average, min, max }) =>
          <span className="price-metric" key={currency}>
            <span>{formatPagePrice({ amount: average, currency })}</span>
            <span className="metric-detail">{formatPagePrice({ amount: min, currency })} ~ {formatPagePrice({ amount: max, currency })}</span>
          </span>) : '—'}/>
        <Metric label="平均评分" value={displayAverage(kpis.averageRating, 2)}/>
        <Metric label="平均评论数" value={displayAverage(kpis.averageReviewCount, 1)}/>
        <Metric label="低评论新品机会占比" value={percent(kpis.lowReviewShare)}
          detail={'少于 10 条 · 已识别 ' + kpis.reviewCoverage + '/' + kpis.total}/>
        <Metric label="Genius 占比" value={percent(kpis.geniusShare)}/>
        <Metric label="Top 1 品牌占比" value={kpis.topBrand ? kpis.topBrand.name + ' · ' + percent(kpis.topBrand.share) : '—'}
          detail={kpis.topBrand ? kpis.topBrand.count + '/' + kpis.total + ' 款' : undefined}/>
      </dl>
      {expanded && <ListingMarketAnalysis products={products} kpis={kpis}/>}
    </div>
  </section>;
}
