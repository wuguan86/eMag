import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, ChevronLeft, Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { downloadBlob } from '../../utils/imageDownload';
import { formatPagePrice } from '../../utils/productSignals';
import { start1688ImageSearch } from '../../utils/start1688ImageSearch';
import { calculateListingKpis, filterAndSortListing, formatListingCsv, type ListingFilters, type ListingSort, type SortField } from './listingData';
import type { ListingProduct } from './listingProduct';
import { ListingTable } from './ListingTable';

const initialFilters: ListingFilters = { excludePromoted: false, lowReviewsOnly: false, geniusOnly: false, keyword: '' };
const percent = (value: number | null) => value === null ? '—' : (value * 100).toFixed(1) + '%';
const displayAverage = (value: number | null, digits: number) => value?.toFixed(digits) ?? '—';

function Metric({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return <div className="metric"><dt>{label}</dt><dd>{value}</dd>{detail && <dd className="metric-detail">{detail}</dd>}</div>;
}

function ListingOverview({ products }: { products: readonly ListingProduct[] }) {
  const kpis = calculateListingKpis(products);
  return <section className="overview" aria-labelledby="market-overview">
    <h3 id="market-overview">市场概览</h3>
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
  </section>;
}

export function ListingPanel({ products, refresh }: { products: readonly ListingProduct[]; refresh: () => number }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const [sort, setSort] = useState<ListingSort | null>(null);
  const [refreshNote, setRefreshNote] = useState('');
  const [imageSearchStatus, setImageSearchStatus] = useState<{ text: string; error?: boolean; pending?: boolean }>({ text: '' });
  const launcher = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const restoreLauncherFocus = useRef(false);
  const visible = open ? filterAndSortListing(products, filters, sort) : [];
  const showSeller = products.some((product) => product.seller !== null || product.isEmagSeller === true);
  useEffect(() => {
    if (open) drawer.current?.focus();
    else if (restoreLauncherFocus.current) {
      launcher.current?.focus();
      restoreLauncherFocus.current = false;
    }
  }, [open]);

  const hide = (close = false) => {
    restoreLauncherFocus.current = true;
    setOpen(false);
    if (close) {
      setExpanded(false);
      setRefreshNote('');
    }
  };
  const sortBy = (field: SortField) =>
    setSort((current) => ({ field, direction: current?.field === field && current.direction === 'asc' ? 'desc' : 'asc' }));
  const exportCsv = () => downloadBlob(new Blob([formatListingCsv(visible)], { type: 'text/csv;charset=utf-8' }), 'emag-listing.csv', 'csv');
  const searchImage = (product: ListingProduct) => {
    if (!product.imageUrl || imageSearchStatus.pending) return;
    setImageSearchStatus({ text: '正在为 1688 准备商品图片…', pending: true });
    void start1688ImageSearch(product.imageUrl, product.id).then(
      () => setImageSearchStatus({ text: '图片已交给 1688，请查看新标签页。' }),
      (error: Error) => setImageSearchStatus({ text: error.message, error: true }),
    );
  };

  return <div className="workspace" lang="zh-CN" dir="ltr">
    {open && <section id="emag-listing-panel" ref={drawer} tabIndex={-1} className={expanded ? 'drawer expanded' : 'drawer'} aria-labelledby="listing-title"
      onKeyDown={(event) => { if (event.key === 'Escape') hide(); }}>
      <header className="drawer-header">
        <h2 id="listing-title">批量选品数据透视</h2>
        <div className="window-controls">
          <button type="button" className="icon-button" aria-label="最小化" title="最小化" onClick={() => hide()}><Minus size={18}/></button>
          <button type="button" className="icon-button" aria-label={expanded ? '恢复窗口' : '最大化'} title={expanded ? '恢复窗口' : '最大化'}
            onClick={() => setExpanded((current) => !current)}>{expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>
          <button type="button" className="icon-button close" aria-label="关闭面板" title="关闭面板" onClick={() => hide(true)}><X size={19}/></button>
        </div>
      </header>
      <div className="body-scroll">
        <ListingOverview products={products}/>
        <div className="toolbar">
          <div className="filters" role="group" aria-label="商品筛选">
            <input type="search" placeholder={showSeller ? '搜索标题、品牌、卖家或 ID' : '搜索标题、品牌或 ID'} aria-label="关键词搜索"
              value={filters.keyword} onChange={(event) => setFilters({ ...filters, keyword: event.target.value })}/>
            {([
              ['excludePromoted', '排除广告位 (Promovat)'],
              ['lowReviewsOnly', '仅看低评论 (<10)'],
              ['geniusOnly', '仅看 Genius'],
            ] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={filters[key]}
              onChange={(event) => setFilters({ ...filters, [key]: event.target.checked })}/>{label}</label>)}
          </div>
          <div className="toolbar-actions">
            <button type="button" onClick={() => setRefreshNote('已读取本页 ' + refresh() + ' 款')}>🔄 重新抓取本页</button>
            <button type="button" className="primary" disabled={visible.length === 0} onClick={exportCsv}>📥 导出 CSV</button>
          </div>
        </div>
        <div className="table-caption">
          <span aria-live="polite">显示 {visible.length} / {products.length} 款</span>
          {refreshNote && <span role="status">{refreshNote}</span>}
          {imageSearchStatus.text && <span role={imageSearchStatus.error ? 'alert' : 'status'}>{imageSearchStatus.text}</span>}
        </div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="选品数据表">
          <ListingTable products={visible} sort={sort} onSort={sortBy} onImageSearch={searchImage} showSeller={showSeller}
            imageSearchPending={!!imageSearchStatus.pending}/>
        </div>
      </div>
    </section>}
    {!open && <div className="dock">
      <button type="button" ref={launcher} className="launcher" aria-expanded={false}
        onClick={() => setOpen(true)}><Box size={20} aria-hidden="true"/>批量透视 ({products.length})<ChevronLeft size={13} aria-hidden="true"/></button>
    </div>}
  </div>;
}
