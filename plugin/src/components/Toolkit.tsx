import { useCallback, useEffect, useState } from 'react';
import { Box, Check, RotateCw, ShieldCheck, X } from 'lucide-react';
import type { ProductSnapshot } from '../types';
import { ProductFollowSelling } from './ProductFollowSelling';
import { ProfitCalculator } from './ProfitCalculator';
import { GPSRLabelTab } from './GPSRLabelTab';
import { ErrorBoundary } from './ErrorBoundary';
import { useStorageStatus } from '../storage/hooks';
import { flushStorage } from '../storage/localStore';
import { FeedbackDialog } from './FeedbackDialog';
import { PrivacyButton } from './PrivacyButton';
import { AccountDialog } from './AccountDialog';
import complianceStyles from './compliance.css?inline';

export function Toolkit({ product, onClose, popup = false }: { product: ProductSnapshot | null; onClose?: () => void; popup?: boolean }) {
  const [tab, setTab] = useState<'follow' | 'label' | 'profit'>(popup ? 'label' : 'follow');
  const [is1688Page, setIs1688Page] = useState(false);
  const [suggestedSale, setSuggestedSale] = useState<{ productId: string; price: number } | null>(null);
  const { error, saving } = useStorageStatus();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  useEffect(() => {
    if (!globalThis.chrome?.tabs) return;
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([activeTab]) => {
      let hostname = '';
      try { hostname = activeTab?.url ? new URL(activeTab.url).hostname : ''; } catch { hostname = ''; }
      const on1688 = hostname === '1688.com' || hostname.endsWith('.1688.com');
      setIs1688Page(on1688);
      if (on1688) setTab('label');
    }).catch(() => undefined);
  }, []);
  return <div className="toolkit">
    <style>{complianceStyles}</style>
    <header className="app-header"><div className="brand-mark"><Box size={23}/></div><div className="brand-copy"><strong>eMAG <span>卖家工具箱</span></strong><small>商品洞察与包装合规</small></div>{onClose && <button className="icon-button" onClick={onClose} aria-label="收起侧栏"><X size={20}/></button>}</header>
    <nav className="tab-bar" aria-label="工具模块">
      {!is1688Page && <button aria-pressed={tab === 'follow'} onClick={() => setTab('follow')}>商品跟卖</button>}
      <button aria-pressed={tab === 'label'} onClick={() => setTab('label')}>GPSR 标签</button>
      <button aria-pressed={tab === 'profit'} onClick={() => setTab('profit')}>利润计算</button>
    </nav>
    <div className="workspace" key={tab}><ErrorBoundary key={tab}>
      {tab === 'follow' && (product
        ? <ProductFollowSelling product={product} onApplyPrice={(price) => { setSuggestedSale({ productId: product.productId, price }); setTab('profit'); }}/>
        : <p className="notice amber">请在 eMAG 商品详情页打开工具箱，查看商品跟卖信息。</p>)}
      {tab === 'label' && <GPSRLabelTab key="label" product={product} is1688Page={is1688Page}/>}
      {tab === 'profit' && <ProfitCalculator key={product?.productId ?? 'manual'} product={product}
        suggestedSalePrice={product && suggestedSale?.productId === product.productId ? suggestedSale.price : null}/>}
    </ErrorBoundary></div>
    <footer className="app-footer">{error ? <><span className="field-error">{error}</span><button className="text-button" onClick={() => { void flushStorage(); }}>重试</button></> : <><span>{saving ? <RotateCw size={12} className="spin"/> : <Check size={12}/>} {saving ? '正在保存' : '本地保存'}</span><span><ShieldCheck size={12}/>隐私存储</span></>}</footer>
    <div className="toolkit-bottom"><p>表单保存在本机，品名服务和图搜会发送所需品名或图片。</p><div className="toolkit-links"><button className="text-button" onClick={() => setFeedbackOpen(true)}>问题反馈 / 功能定制</button><AccountDialog/><PrivacyButton/></div></div>
    {feedbackOpen && <FeedbackDialog onClose={closeFeedback} showWechat/>}
  </div>;
}
