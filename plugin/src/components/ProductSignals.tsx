import type { ProductSnapshot } from '../types';
import { formatPagePrice } from '../utils/productSignals';

export function ProductSignals({ product, onApplyPrice }: { product: ProductSnapshot; onApplyPrice: (price: number) => void }) {
  const reviews = product.reviewActivity;
  const sellers = product.newOfferSellers;
  const count = product.otherOfferCount;
  const minimum = product.lowestNewOffer ?? (product.lowestOtherOfferRon == null ? null : { amount: product.lowestOtherOfferRon, currency: 'RON' });
  const refurbished = product.refurbishedOffer;
  const refurbishedPrice = refurbished?.available ? refurbished.startingPrice : null;
  const rating = product.productRating;
  const mainSellerPresent = !!product.sellerName;
  const parsedThirdPartyCount = sellers?.filter((seller) => seller.sellerType === 'third-party').length ?? 0;
  const fallbackPrimaryPrice = count === 0 && product.isEmagSeller === true && product.pagePrice?.currency === 'RON'
    ? product.pagePrice.amount : null;
  const drawerPending = !!product.offersCollapsed && count !== null && parsedThirdPartyCount < count;
  const actionableLowestPrice = product.lowestOtherOfferRon ?? fallbackPrimaryPrice
    ?? (drawerPending && product.pagePrice?.currency === 'RON' ? product.pagePrice.amount : null);
  const displayLowestPrice = actionableLowestPrice;
  const knownCollapsedCount = count ?? 0;
  return <>
    <div><dt>近期评论活性</dt><dd className="product-signal">
      <span>最新评论时间 {reviews?.latestDate ? <time dateTime={reviews.latestDate}>{reviews.latestDate}</time> : '暂无'}</span>
      <span>近 30 天可见新增 {reviews?.recentCount == null ? '暂无' : `${reviews.recentCount} 条`}</span>
      {reviews?.incomplete !== false && <small className="muted">当前页面未加载完整评论列表</small>}
    </dd></div>
    <div><dt>商品评分</dt><dd>{rating && [rating.score, rating.reviewCount, rating.recommendationPercent].some((value) => value !== null)
      ? `${rating.score === null ? '暂无评分' : `${rating.score.toFixed(2)}★`} · ${rating.reviewCount === null ? '评论数暂无' : `${rating.reviewCount} 条评论`} · ${rating.recommendationPercent === null ? '推荐率暂无' : `${rating.recommendationPercent}% 推荐`}`
      : '暂无'}</dd></div>
    <div className="new-offer-row"><dt>跟卖报价 (全新)</dt><dd className="product-signal">
      <span className="new-offer-count">{count === 0 && mainSellerPresent
        ? `仅主卖家在售（共 1 家 · ${product.sellerName}）`
        : count == null ? '第三方跟卖数 暂无' : `第三方跟卖数 ${count} 家${mainSellerPresent ? `（含主卖家共 ${count + 1} 家）` : ''}`}</span>
      {displayLowestPrice !== null
        ? <button className="text-button" type="button" onClick={() => onApplyPrice(displayLowestPrice)}>
          {product.offersCollapsed ? '当前可见最低' : '最低报价'}: {displayLowestPrice.toFixed(2)} RON · 用此价试算
        </button>
        : <span>最低价 {minimum ? formatPagePrice(minimum) : '暂无'}</span>}
      {!!sellers?.length && <details className="offer-details">
        <summary>查看卖家报价</summary>
        <ul>{sellers.map((seller, index) => <li key={seller.name ?? index}>
          <strong>{seller.name ?? '卖家名称暂无'}{seller.sellerType === 'primary' ? '（主卖家）' : seller.sellerType === 'third-party' ? '（第三方）' : ''}</strong>
          <span>{seller.price ? formatPagePrice(seller.price) : '报价暂无'}</span>
          {seller.delivery && <small className="muted">{seller.delivery}</small>}
        </li>)}</ul>
      </details>}
      {drawerPending
        ? <small className="muted">检测到 {knownCollapsedCount} 家折叠第三方报价（点开网页 &quot;vezi toate ofertele&quot; 后自动读取明细）</small>
        : product.offersCollapsed && count === null && !product.offerDrawerLoaded
          ? <small className="muted">页面存在更多报价折叠，当前列表未完整加载</small> : null}
    </dd></div>
    {refurbishedPrice && Number.isFinite(refurbishedPrice.amount) && refurbishedPrice.amount > 0 &&
      <div><dt>开箱/翻新 (Resigilate)</dt><dd>有报价 · 起售价 {formatPagePrice(refurbishedPrice)}</dd></div>}
  </>;
}
