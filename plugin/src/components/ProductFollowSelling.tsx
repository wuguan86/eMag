import { useState } from 'react';
import { ArrowUpRight, Download, ImageOff, Info } from 'lucide-react';
import type { ProductSnapshot } from '../types';
import { isAwaitingProductContent } from '../utils/productStatus';
import { normalizeReference } from '../utils/productMetadata';
import { formatPagePrice } from '../utils/productSignals';
import { start1688ImageSearch } from '../utils/start1688ImageSearch';
import { ProductOfferCard, ProductSignals } from './ProductSignals';
import { Section } from './Fields';
import followSellingStyles from './profit.css?inline';

export function ProductFollowSelling({ product, onApplyPrice }: {
  product: ProductSnapshot;
  onApplyPrice: (price: number) => void;
}) {
  const [imageStatus, setImageStatus] = useState<'idle' | 'preparing' | 'ready' | 'error'>('idle');
  const [imageError, setImageError] = useState('');
  const whiteLabel = product.brandName && ['oem', 'generic', 'fara brand'].includes(normalizeReference(product.brandName));
  const awaitingContent = isAwaitingProductContent(product);
  const pagePrice = product.pagePrice ?? (product.priceRon === null ? null : { amount: product.priceRon, currency: 'RON' as const });
  const prepareImageSearch = () => {
    if (!product.imageUrl || imageStatus === 'preparing') return;
    setImageStatus('preparing');
    setImageError('');
    void start1688ImageSearch(product.imageUrl, product.productId).then(() => setImageStatus('ready'), (error: Error) => {
      setImageError(error.message);
      setImageStatus('error');
    });
  };

  return <>
    <style>{followSellingStyles}</style>
    <Section title="当前商品" detail={awaitingContent ? '等待页面内容' : product.missingFields.length ? '解析不全' : '已读取页面'}>
      <div className="product-summary">
        {product.imageUrl ? <img className="product-image" src={product.imageUrl} alt="商品主图" referrerPolicy="no-referrer"/> : <div className="product-image placeholder"><ImageOff size={24}/></div>}
        <div className="product-copy"><h3>{product.title ?? '未读取到商品标题'}</h3><div className="price">{pagePrice ? formatPagePrice(pagePrice) : '暂无'}</div>
          <span className={product.isGenius === true ? 'badge blue' : 'badge'}>{product.isGenius == null ? 'Genius 资格暂无' : product.isGenius ? 'Genius' : '非 Genius'}</span>
        </div>
      </div>
      <dl className="facts"><div><dt>类目</dt><dd>{product.breadcrumbs?.join(' / ') ?? '未识别'}</dd></div><div><dt>品牌</dt><dd>{product.brandName ?? '品牌未识别'}</dd></div>
        <div><dt>销售方</dt><dd>{product.sellerName ?? '未识别'}</dd></div>
        <ProductSignals product={product}/>
      </dl>
      <ProductOfferCard product={product} onApplyPrice={onApplyPrice}/>
      <div className="risk-badges">
        {product.isEmagSeller === true && <span className="badge red">eMAG 自营（跟卖高风险）</span>}
        {product.brandName && <span className={`badge ${whiteLabel ? 'green' : 'orange'}`}>{whiteLabel ? '白牌/OEM，可评估跟卖' : `品牌商品（${product.brandName}），跟卖需品牌授权`}</span>}
      </div>
      {product.missingFields.length > 0 && <p className="notice amber"><Info size={14}/>{awaitingContent ? '尚未读取到商品内容；请等待页面加载，如出现真人验证请完成后等待自动重试。' : '部分字段未读取，请核对商品页；未知数量不代表没有跟卖。'}</p>}
      <button className="button primary full" onClick={prepareImageSearch} disabled={!product.imageUrl || imageStatus === 'preparing'}>
        {imageStatus === 'preparing' ? '正在上传并搜索' : '🔍 一键 1688 搜同款货源'} {imageStatus === 'preparing' ? <Download size={16}/> : <ArrowUpRight size={16}/>}
      </button>
      {imageStatus === 'ready' && <p className="muted" role="status">图片任务已交给 1688。请查看新标签页的自动上传状态提示和搜索结果。</p>}
      {imageStatus === 'error' && <p className="field-error" role="alert">{imageError}</p>}
    </Section>
  </>;
}
