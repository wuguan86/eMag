import { createRoot, type Root } from 'react-dom/client';
import { ListingPanel } from './ListingPanel';
import { hasListingBrandFilterMutation, loadListingBrands, type ListingBrandDictionary } from './listingBrands';
import { listingMarketFromUrl } from './listingRoute';
import { cardSelector, parseListing } from './parseListing';
import stylesheet from './listing.css?inline';

declare global { interface Window { __emagListingCleanup?: () => void } }

function observeListing() {
  let host: HTMLElement | null = null;
  let root: Root | null = null;
  let fingerprint = '';
  let lastUrl = '';
  let brandRequestUrl = '';
  let pageBrands: ListingBrandDictionary | null = null;
  let debounce: ReturnType<typeof setTimeout> | undefined;

  const unmount = () => {
    root?.unmount();
    host?.remove();
    root = null;
    host = null;
    fingerprint = '';
  };
  const refresh = () => {
    clearTimeout(debounce);
    lastUrl = location.href;
    if (!listingMarketFromUrl(lastUrl)) {
      unmount();
      return 0;
    }
    const currentUrl = new URL(lastUrl);
    const isSearch = /^\/search(?:\/|$)/iu.test(currentUrl.pathname);
    if (!isSearch) {
      pageBrands = null;
      brandRequestUrl = '';
    } else if (brandRequestUrl !== lastUrl) {
      brandRequestUrl = lastUrl;
      pageBrands = null;
      void loadListingBrands(document, lastUrl).then((brands) => {
        if (location.href !== lastUrl) return;
        pageBrands = brands;
        refresh();
      });
    }
    const products = parseListing(document, lastUrl, pageBrands);
    const nextFingerprint = JSON.stringify(products);
    if (!host?.isConnected) {
      if (!products.length) return 0;
      unmount();
      host = document.createElement('div');
      host.id = 'emag-batch-listing-root';
      const shadow = host.attachShadow({ mode: 'open' });
      // 使用扩展自带的样式表，避免宿主站点的内联样式策略影响抽屉。
      const panelStyles = new CSSStyleSheet();
      panelStyles.replaceSync(stylesheet);
      shadow.adoptedStyleSheets = [panelStyles];
      const container = document.createElement('div');
      shadow.append(container);
      document.documentElement.append(host);
      root = createRoot(container);
    }
    if (nextFingerprint !== fingerprint) {
      fingerprint = nextFingerprint;
      root?.render(<ListingPanel products={products} refresh={refresh}/>);
    }
    return products.length;
  };
  const schedule = () => {
    clearTimeout(debounce);
    debounce = setTimeout(refresh, 200);
  };
  const hasCard = (node: Node) => node instanceof Element && (node.matches(cardSelector) || !!node.querySelector(cardSelector));
  const observer = new MutationObserver((records) => {
    if (location.href !== lastUrl) {
      schedule();
      return;
    }
    if (!listingMarketFromUrl(lastUrl)) return;
    if (host && !host.isConnected) schedule();
    else {
      const hasCardMutation = records.some((record) => {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        return target?.closest(cardSelector) || (record.type === 'attributes' && hasCard(record.target))
          || [...record.addedNodes, ...record.removedNodes].some(hasCard);
      });
      if (hasCardMutation) schedule();
      else {
        const changedNodes = records.flatMap((record) => [record.target, ...record.addedNodes, ...record.removedNodes]);
        if (hasListingBrandFilterMutation(document, changedNodes, cardSelector)) schedule();
      }
    }
  });
  // 翻页或筛选会替换卡片网格，延迟合并通知后统一读取当前 DOM。
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  const interval = setInterval(() => { if (!document.hidden && location.href !== lastUrl) refresh(); }, 750);
  window.addEventListener('popstate', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
  return () => {
    observer.disconnect();
    clearInterval(interval);
    clearTimeout(debounce);
    window.removeEventListener('popstate', refresh);
    window.removeEventListener('pageshow', refresh);
    unmount();
  };
}

window.__emagListingCleanup?.();
window.__emagListingCleanup = listingMarketFromUrl(location.href) ? observeListing() : undefined;
