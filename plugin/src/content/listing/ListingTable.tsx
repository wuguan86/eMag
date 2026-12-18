import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { formatPagePrice } from '../../utils/productSignals';
import type { ListingSort, SortField } from './listingData';
import type { ListingProduct } from './listingProduct';

const sortLabels: Record<SortField, string> = { price: '售价', rating: '评分', reviewCount: '评论数' };

function SortHeading({ field, sort, onSort }: { field: SortField; sort: ListingSort | null; onSort: (field: SortField) => void }) {
  const direction = sort?.field === field ? sort.direction : null;
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown;
  return <th scope="col" className="numeric" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}>
    <button type="button" onClick={() => onSort(field)}>{sortLabels[field]} <Icon size={13} aria-hidden="true"/></button>
  </th>;
}

export function ListingTable({ products, sort, onSort, onImageSearch, imageSearchPending, showSeller }: {
  products: readonly ListingProduct[];
  sort: ListingSort | null;
  onSort: (field: SortField) => void;
  onImageSearch: (product: ListingProduct) => void;
  imageSearchPending: boolean;
  showSeller: boolean;
}) {
  return <table aria-label="本页商品透视">
    <thead><tr>
      <th scope="col" className="product-column">商品 / ID</th>
      <th scope="col">品牌</th>
      <SortHeading field="price" sort={sort} onSort={onSort}/>
      <th scope="col" className="numeric">原价 / 折扣</th>
      <SortHeading field="rating" sort={sort} onSort={onSort}/>
      <SortHeading field="reviewCount" sort={sort} onSort={onSort}/>
      <th scope="col">标签</th>
      {showSeller && <th scope="col">卖家</th>}
      <th scope="col">操作</th>
    </tr></thead>
    <tbody>
      {products.map((product, index) => <tr key={product.id ? product.id + ':' + product.isPromoted : index}>
        <td><div className="product">
          <div className="thumbnail">
            {product.imageUrl && <img key={product.imageUrl} src={product.imageUrl} alt="" loading="lazy"
              decoding="async" onError={(event) => { event.currentTarget.hidden = true; }}/>}
            <span aria-label="主图未读取">—</span>
          </div>
          <div className="product-name"><strong>{product.title ?? '—'}</strong><small>{product.id ?? '—'}</small></div>
        </div></td>
        <td>{product.brand ?? '—'}</td>
        <td className="numeric sale-price">{product.price ? formatPagePrice(product.price) : '—'}</td>
        <td className="numeric">
          <span className={product.discount === null ? undefined : 'old-price'}>{product.originalPrice ? formatPagePrice(product.originalPrice) : '—'}</span>
          {product.discount !== null && <small className="discount">−{product.discount}%</small>}
        </td>
        <td className="numeric">{product.rating === null ? '—' : product.rating.toFixed(2)}</td>
        <td className="numeric">{product.reviewCount ?? '—'}</td>
        <td><div className="badges">
          {product.isPromoted && <span className="badge promoted" title="Promovat">广告</span>}
          {product.isGenius && <span className="badge">Genius</span>}
          {!product.isPromoted && !product.isGenius && '—'}
        </div></td>
        {showSeller && <td>{product.isEmagSeller ? <span className="badge self-operated">eMAG 自营</span> : product.seller ?? '—'}</td>}
        <td><div className="row-actions">
          <button type="button" className="text-action" disabled={!product.imageUrl || imageSearchPending}
            onClick={(event) => { if (event.isTrusted) onImageSearch(product); }}>1688 搜同款</button>
          {product.url ? <a className="text-action" href={product.url} target="_blank" rel="noopener noreferrer">打开详情</a>
            : <span className="text-action unavailable">打开详情</span>}
        </div></td>
      </tr>)}
      {products.length === 0 && <tr><td className="empty" colSpan={showSeller ? 9 : 8}>没有符合条件的商品</td></tr>}
    </tbody>
  </table>;
}
