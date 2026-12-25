import { ChevronDown } from 'lucide-react';
import type { ProductSnapshot } from '../types';
import { formatPagePrice } from '../utils/productSignals';

export function ProductSignals({ product }: { product: ProductSnapshot }) {
  const reviews = product.reviewActivity;
  const refurbished = product.refurbishedOffer;
  const refurbishedPrice = refurbished?.available ? refurbished.startingPrice : null;
  const rating = product.productRating;

  return <>
    <div><dt>近期评论活性</dt><dd className="product-signal">
      <span>最新评论时间 {reviews?.latestDate ? <time dateTime={reviews.latestDate}>{reviews.latestDate}</time> : '暂无'}</span>
      <span>近 30 天可见新增 {reviews?.recentCount == null ? '暂无' : `${reviews.recentCount} 条`}</span>
      {reviews?.incomplete !== false && <small className="muted">当前页面未加载完整评论列表</small>}
    </dd></div>
    <div><dt>商品评分</dt><dd>{rating && [rating.score, rating.reviewCount, rating.recommendationPercent].some((value) => value !== null)
      ? `${rating.score === null ? '暂无评分' : `${rating.score.toFixed(2)}★`} · ${rating.reviewCount === null ? '评论数暂无' : `${rating.reviewCount} 条评论`} · ${rating.recommendationPercent === null ? '推荐率暂无' : `${rating.recommendationPercent}% 推荐`}`
      : '暂无'}</dd></div>
    {refurbishedPrice && Number.isFinite(refurbishedPrice.amount) && refurbishedPrice.amount > 0 &&
      <div><dt>开箱/翻新 (Resigilate)</dt><dd>有报价 · 起售价 {formatPagePrice(refurbishedPrice)}</dd></div>}
  </>;
}

export function ProductOfferCard({ product, onApplyPrice }: { product: ProductSnapshot; onApplyPrice: (price: number) => void }) {
  const sellers = product.newOfferSellers;
  const count = product.otherOfferCount;
  const minimum = product.lowestNewOffer ?? (product.lowestOtherOfferRon == null ? null : { amount: product.lowestOtherOfferRon, currency: 'RON' });
  const mainSellerPresent = !!product.sellerName;
  const parsedThirdPartyCount = sellers?.filter((seller) => seller.sellerType === 'third-party').length ?? 0;
  const fallbackPrimaryPrice = count === 0 && product.isEmagSeller === true && product.pagePrice?.currency === 'RON'
    ? product.pagePrice.amount : null;
  const drawerPending = !!product.offersCollapsed && count !== null && parsedThirdPartyCount < count;
  const actionableLowestPrice = product.lowestOtherOfferRon ?? fallbackPrimaryPrice
    ?? (drawerPending && product.pagePrice?.currency === 'RON' ? product.pagePrice.amount : null);
  const knownCollapsedCount = count ?? 0;
  const sellerCountNote = count === 0 && mainSellerPresent
    ? '仅主卖家在售'
    : count !== null && mainSellerPresent ? `含主卖家共 ${count + 1} 家` : null;
  const needsOfferDetails = drawerPending || (product.offersCollapsed && count === null && !product.offerDrawerLoaded);

  return (
    <div className="new-offer-card">
      <div className="offer-card-header">
        <span className="offer-card-title">跟卖报价（全新）</span>
        <div className="offer-count-group">
          <strong className="new-offer-count">{count === null ? '跟卖数暂无' : `${count} 家跟卖`}</strong>
          {sellerCountNote && <span className="offer-seller-count-note">{sellerCountNote}</span>}
        </div>
      </div>
      <div className="offer-card-price">
        <div className="offer-price-row">
          <div className="offer-price-copy">
            <span className="offer-price-label">{product.offersCollapsed ? '当前可见最低' : '最低报价'}</span>
            <strong className="offer-price-value">{actionableLowestPrice !== null
              ? `${actionableLowestPrice.toFixed(2)} RON`
              : minimum ? formatPagePrice(minimum) : '暂无'}</strong>
          </div>
          {actionableLowestPrice !== null && <button className="offer-apply" type="button" onClick={() => onApplyPrice(actionableLowestPrice)}>用此价试算</button>}
        </div>
        {needsOfferDetails && <small className="offer-hint">需点开网页获取完整明细{drawerPending ? `（${knownCollapsedCount} 家报价尚未加载）` : ''}</small>}
        {!!sellers?.length && <details className="offer-details">
          <summary>
            <span>查看卖家报价</span>
            <span className="offer-details-indicator">
              <span>{sellers.length} 家</span>
              <ChevronDown size={12} aria-hidden="true"/>
            </span>
          </summary>
          <ul>{sellers.map((seller, index) => <li key={seller.name ?? index}>
            <strong>{seller.name ?? '卖家名称暂无'}{seller.sellerType === 'primary' ? '（主卖家）' : seller.sellerType === 'third-party' ? '（第三方）' : ''}</strong>
            <span>{seller.price ? formatPagePrice(seller.price) : '报价暂无'}</span>
            {seller.delivery && <small className="muted">{seller.delivery}</small>}
          </li>)}</ul>
        </details>}
      </div>
    </div>
  );
}
