// 将站点选择器集中管理，页面结构变化时只需调整这一处。
import { emagMarketFromUrl } from './emagMarket';
import { productIdFromUrl } from './structuredProduct';

export const productGallerySelector = '.product-pictures-gallery, #product-gallery, .product-gallery';
export const mainImageSelector = '#main-image, [data-main-image], [data-product-image], img[itemprop="image"], #product-gallery [data-ph-id="image-0"] img';

export const newOfferSection = '#other-offers, #multiple-offers, [data-other-offers], [data-new-offers], .other-offers, .product-other-offers, .multiple-offers, [data-test="other-offers"]';
export const refurbishedSection = '#resigilate, #resealed-offers, #resealed-products, [id*="resigilat" i], [id*="resealed" i], [data-resealed], [data-resigilate], [data-refurbished-offers], [class*="resigilat" i], [class*="resealed" i], .refurbished-offers, [data-test*="resealed"], [data-test*="resigilate"]';
export const buyBoxSelector = '.product-highlight, .product-page-pricing, .product-buy-box, [data-product-buy-box], [data-test="buy-box"]';
export const offerRowSelector = '[data-offer-id], [data-offer-seller], .offer-row, .offer-item, .other-offer, .other-offers-item, .multiple-offer, .multiple-offers-item, [itemtype$="/Offer"], [data-test="offer-row"], [data-test="offer-item"]';

export const productSelectors = {
  title: ['h1.page-title', '[data-test="page-title"]', 'h1[itemprop="name"]', '[data-product-title]', 'h1'],
  price: ['[data-test="main-price"]', '.product-highlight .product-new-price', '.product-new-price', '[data-current-price]', '[itemprop="price"]'],
  image: [mainImageSelector, '.product-pictures-gallery img', '#product-gallery img', '.product-gallery img', '[itemprop="image"]'],
  seller: ['.product-seller', '.seller-info', '[data-seller-name]', '[itemprop="seller"]', '.seller-name'],
  vendorLink: `:is(${buyBoxSelector}) a:is([href*="/v?"], [href$="/v"])`,
  brand: ['.product-brand-link', '[data-brand-name]', '[itemprop="brand"]', '.product-brand', '.specifications-table tr', '#specifications tr', 'table tr'],
  breadcrumbs: ['.section-breadcrumbs ol.breadcrumb', 'ol.breadcrumb', 'nav[aria-label*="breadcrumb" i]', '[itemtype$="/BreadcrumbList"]'],
} as const;

export function isCurrentProductNode(element: Element, allowProductGallery = false): boolean {
  // 推荐、相似商品和历史价格区共享价格类名，必须先排除这些祖先节点。
  const excluded = element.closest([
    '[class*="recommend"]', '[id*="recommend"]', '[class*="similar"]', '[id*="similar"]',
    '[class*="product-card"]', '[class*="card-item"]', '[data-product-card]',
    '[class*="old-price"]', 'del', 's', '[aria-hidden="true"]', '[hidden]', 'template', '.hidden', '[style*="display:none" i]', '[style*="display: none" i]',
    '[itemtype$="/AggregateOffer"]',
    '[class*="installment"]', '[class*="monthly-payment"]', '[data-installment]',
  ].join(','));
  if (excluded) return false;
  // 仅图片解析可放行明确商品图库内部的轮播；价格等字段仍排除所有轮播。
  return !element.closest('[class*="carousel"]') || (allowProductGallery && !!element.closest(productGallerySelector));
}

export function findProductNodes(document: Document, selectors: readonly string[], url: string, includeOtherOffers = false, allowProductGallery = false): Element[] {
  return [...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)].filter((element) => {
    if (!isCurrentProductNode(element, allowProductGallery)) return false;
    if (!includeOtherOffers && element.closest(`${newOfferSection}, ${refurbishedSection}`)) return false;
    const scope = element.closest('[itemscope][itemtype$="/Product"]');
    const identity = scope?.querySelector('[itemprop="url"]');
    const identityUrl = scope?.getAttribute('itemid') ?? identity?.getAttribute('href') ?? identity?.getAttribute('content');
    if (!identityUrl) return true;
    try {
      const candidateUrl = new URL(identityUrl, url).href;
      return emagMarketFromUrl(candidateUrl) === emagMarketFromUrl(url) && productIdFromUrl(candidateUrl) === productIdFromUrl(url);
    } catch { return false; }
  })))];
}

