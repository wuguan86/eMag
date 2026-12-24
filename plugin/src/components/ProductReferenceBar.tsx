import { useState } from 'react';
import { ArrowUpRight, ImageOff } from 'lucide-react';
import type { ProductSnapshot } from '../types';
import { formatPagePrice } from '../utils/productSignals';
import { start1688ImageSearch } from '../utils/start1688ImageSearch';

export function ProductReferenceBar({ product }: { product: ProductSnapshot }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const price = product.pagePrice ?? (product.priceRon === null ? null : { amount: product.priceRon, currency: 'RON' as const });
  const searchSimilar = () => {
    if (!product.imageUrl || status === 'loading') return;
    setStatus('loading');
    setError('');
    void start1688ImageSearch(product.imageUrl, product.productId).then(() => setStatus('ready'), (reason: Error) => {
      setError(reason.message);
      setStatus('error');
    });
  };

  return <div className="profit-product-reference" aria-label="当前商品参考">
    {product.imageUrl ? <img src={product.imageUrl} alt="" referrerPolicy="no-referrer"/> : <span className="profit-reference-placeholder"><ImageOff size={15}/></span>}
    <span className="profit-reference-title" title={product.title ?? ''}>{product.title ?? '未读取到商品标题'}</span>
    <strong>{price ? formatPagePrice(price) : '暂无售价'}</strong>
    <button type="button" onClick={searchSimilar} disabled={!product.imageUrl || status === 'loading'}>
      {status === 'loading' ? '正在搜索' : '1688 搜同款'} <ArrowUpRight size={13}/>
    </button>
    {status === 'ready' && <span className="profit-reference-status" role="status">已提交图搜</span>}
    {status === 'error' && <span className="profit-reference-error" role="alert">{error}</span>}
  </div>;
}
