import { useMemo } from 'react';
import { CircleHelp } from 'lucide-react';
import type { calculateListingKpis } from './listingData';
import { calculateListingMarket, competitionLevels, HIGH_CONCENTRATION } from './listingMarket';
import { calculateListingPriceBands } from './listingPriceBands';
import type { ListingProduct } from './listingProduct';

type Market = ReturnType<typeof calculateListingMarket>;
const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const percent = (value: number) => value.toFixed(1) + '%';

function gaugePoint(score: number, radius: number) {
  const angle = Math.PI * (1 - score / 100);
  return { x: 64 + radius * Math.cos(angle), y: 63 - radius * Math.sin(angle) };
}

function CompetitionGauge({ market }: { market: Market }) {
  const { score, level, dimensions, lowDemand } = market;
  const needle = gaugePoint(score, 46);
  return <section className="analysis-card competition-card" aria-labelledby="competition-title">
    <h4 id="competition-title">赛道竞争指数</h4>
    <button type="button" className="competition-help" aria-label="查看竞争指数明细" aria-describedby="competition-details">
      <CircleHelp size={15} aria-hidden="true"/>
    </button>
    <div className="competition-summary">
      <svg className="competition-gauge" viewBox="0 0 128 80" aria-hidden="true">
        {competitionLevels.map(({ max, tone }, index) => {
          const start = gaugePoint(index === 0 ? 0 : competitionLevels[index - 1].max + 1, 55);
          const end = gaugePoint(max, 55);
          return <path key={tone} className={'gauge-arc ' + tone} d={`M ${start.x} ${start.y} A 55 55 0 0 1 ${end.x} ${end.y}`}/>;
        })}
        <line x1="64" y1="63" x2={needle.x} y2={needle.y}/>
        <circle cx="64" cy="63" r="4"/>
        <text x="9" y="77" textAnchor="middle">0</text>
        <text x="119" y="77" textAnchor="middle">100</text>
      </svg>
      <div>
        <div className="competition-score">{score}<small> / 100</small></div>
        <span className={'competition-level ' + level.tone}>{level.label}</span>
        {level.guidance && <small className="competition-guidance">{level.guidance}</small>}
      </div>
    </div>
    {lowDemand && <p className="competition-warning">需求偏小，谨防无流量伪蓝海</p>}
    <div className="competition-tooltip" id="competition-details" role="tooltip">
      <p>各维度得分（满分 100）</p>
      <dl>{dimensions.map(({ label, weight, score }) => <div key={label}>
        <dt>{label} <small>· 权重 {weight}%</small></dt><dd>{score.toFixed(1)}</dd>
      </div>)}</dl>
    </div>
  </section>;
}

function ConcentrationCard({ market }: { market: Market }) {
  return <section className="analysis-card" aria-labelledby="concentration-title">
    <h4 id="concentration-title">集中度与市场容量</h4>
    <dl className="concentration-metrics">
      <div><dt>TOP 10 商品销量占比</dt><dd>{percent(market.topProductShare)}</dd>
        {!market.concentrationSampleLow && market.topProductShare >= HIGH_CONCENTRATION
          && <dd className="concentration-tag">头部垄断高</dd>}
      </div>
      <div><dt>TOP 10 品牌销量占比</dt><dd>{percent(market.topBrandShare)}</dd>
        {!market.concentrationSampleLow && market.topBrandShare >= HIGH_CONCENTRATION
          && <dd className="concentration-tag">存在品牌壁垒</dd>}
      </div>
      <div><dt>赛道月参考销量（估算）</dt><dd>{numberFormat.format(market.estMonthlySales)}</dd></div>
    </dl>
    {market.concentrationSampleLow && <small className="unknown-share">评论样本偏少，集中度提示暂不显示</small>}
    <small className="unknown-share">未识别/疑似 OEM 占比 {percent(market.unknownBrandShare)}</small>
  </section>;
}

function PriceHeatmap({ bands }: { bands: ReturnType<typeof calculateListingPriceBands> }) {
  const maxShare = Math.max(0, ...bands.map(({ reviewShare }) => reviewShare));
  return <section className="analysis-card heatmap-card" aria-labelledby="heatmap-title">
    <h4 id="heatmap-title">价格带热力分布</h4>
    {bands.length ? <ul className="price-bands">
      {bands.map(({ currency, min, max, productCount, productShare, reviewShare, averageReviews, opportunity }) =>
        <li key={currency + min} className="price-band" data-opportunity={opportunity || undefined}
          data-heat={maxShare ? Math.ceil(reviewShare / maxShare * 5) : 0}>
          <strong>{min === max ? numberFormat.format(min) : `${numberFormat.format(min)}–${numberFormat.format(max)}`} {currency}</strong>
          <span>商品 {productCount} 款 · {percent(productShare)}</span>
          <span>评论占比 <b>{percent(reviewShare)}</b></span>
          <span>平均评论 {averageReviews.toFixed(1)}</span>
          {opportunity && <span className="opportunity-tag" title="评论占比达到各档均分水平，且平均评论低于同币种有价商品均值">机会价格带</span>}
        </li>)}
    </ul> : <p className="heatmap-empty">本页暂无可用售价</p>}
  </section>;
}

export function ListingMarketAnalysis({ products, kpis }: {
  products: readonly ListingProduct[];
  kpis: ReturnType<typeof calculateListingKpis>;
}) {
  const market = useMemo(() => calculateListingMarket(products, kpis), [products, kpis]);
  const bands = useMemo(() => calculateListingPriceBands(products, market.totalReviews), [products, market.totalReviews]);
  return <div className="market-charts">
    <CompetitionGauge market={market}/>
    <ConcentrationCard market={market}/>
    <PriceHeatmap bands={bands}/>
  </div>;
}
