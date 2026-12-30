import type { EmagOfferSeller, ProductDataField, ProductSnapshot } from '../types';
import { parseElementPrice } from './price';
import { emagMarketFromUrl, marketCurrencies } from './emagMarket';
import { readProductMetadata } from './productMetadata';
import { resolveProductImage } from './productImage';
import { missingProductFields } from './productStatus';
import { readPageOtherOfferCount } from './pageState';
import { offerKind, readProductOffers, sellerLabel } from './productOffers';
import { readProductRating, readReviewActivity } from './productReviews';
import { readProductVoucher } from './productVoucher';
import { buyBoxSelector, findProductNodes, isCurrentProductNode, productSelectors } from './selectors';
import { currentStructuredOffer, findStructuredProduct, productIdFromUrl, structuredImage, structuredPrice, structuredSeller } from './structuredProduct';

export function isProductUrl(url: string): boolean {
  return productIdFromUrl(url) !== null;
}

function cleanText(value: string | null | undefined): string | null {
  return value?.replace(/\s+/g, ' ').trim() || null;
}

function sellerNameText(value: string | null | undefined): string | null {
  return cleanText(value)?.replace(/\s+\d(?:[.,]\d+)\s*(?:[★⭐]|(?:stele|stars?))?$/iu, '').trim() || null;
}

const hungarianSellerLabel = /(?:^|\s)forgalmazza(?:\s+a\(z\))?\s*:\s*/iu;
const hungarianDeliveryLabel = /kiszállítja\s*:\s*/iu;

function precedingSellerText(element: Element, buyBox: Element | null): string {
  // 商家链接外可能还有评分容器，允许向上定位标签，范围止于当前购买框。
  for (let node: Element | null = element; node?.parentElement; node = node.parentElement) {
    const siblings = [...node.parentElement.childNodes];
    const text = siblings.slice(0, siblings.indexOf(node)).map((sibling) => sibling.textContent ?? '').join(' ').trim();
    if (text || !buyBox || node.parentElement === buyBox) return text;
  }
  return '';
}

function domSeller(element: Element, isHungarian: boolean): string | null {
  const parent = element.parentElement;
  const preceding = precedingSellerText(element, isHungarian ? parent?.closest(buyBoxSelector) ?? null : null);
  if (isHungarian && preceding.split(hungarianDeliveryLabel, 2)[1] === '') return null;
  if (isHungarian && element.matches('a') && preceding.split(hungarianSellerLabel, 2)[1] === '') {
    return sellerNameText(element.textContent);
  }
  const hasLeadingSellerContext = /(?:v[âa]ndut(?:[ăa])?|livrat)[^.!?]{0,60}\sde\s*:?\s*$/i.test(preceding);
  const context = element.closest('.product-seller, .seller-info')
    ?? (hasLeadingSellerContext && parent && !parent.matches('body, html') && (parent.textContent?.length ?? 0) < 500 ? parent : element);
  const text = cleanText(context.textContent);
  if (isHungarian && text) {
    const sellerText = text.split(hungarianSellerLabel, 2)[1];
    if (sellerText !== undefined) return sellerNameText(sellerText.split(hungarianDeliveryLabel, 1)[0]);
    if (hungarianDeliveryLabel.test(text)) return null;
  }
  const explicit = element.getAttribute('data-seller-name');
  if (explicit) return sellerNameText(explicit);
  // 配送方可能同样是 eMAG；只截取罗马尼亚语“销售方”之后、配送说明之前的名称。
  const soldBy = /v[âa]ndut(?:[ăa])?\s+(?:[șs]i\s+livrat\s+)?de\s*:?\s*(.+?)(?=\s+(?:[șs]i\s+)?livrat|$)/i.exec(text ?? '');
  if (soldBy) return sellerNameText(soldBy[1]);
  if (/livrat/i.test(text ?? '')) return null;
  if (element.matches('[itemprop="seller"]')) {
    const name = element.querySelector('[itemprop="name"]');
    if (name) return sellerNameText(name.getAttribute('content') ?? name.textContent);
  }
  if (!text) return null;
  if (element.matches('.seller-name, [itemprop="seller"]')) return sellerNameText(element.textContent);
  return null;
}

export function parseProduct(document: Document, url: string): ProductSnapshot {
  return readProductSnapshot(document, url).product;
}

const geniusBadge = '.label-genius, .genius-badge, [data-genius-eligible], [data-genius], [data-test="genius-badge"], .stock-and-genius :is(img[alt*="genius" i], img[src*="genius" i], [aria-label*="genius" i])';

function readGenius(priceNode: Element) {
  const box = priceNode.closest(buyBoxSelector) ?? priceNode.parentElement?.closest('[itemtype$="/Offer"]') ?? priceNode.parentElement;
  const scope = box && !box.matches('body, html, main') ? box : priceNode;
  const candidates = [scope, ...scope.querySelectorAll(geniusBadge)].filter((node) =>
    node.matches(geniusBadge) && isCurrentProductNode(node) && !offerKind(node));
  const badge = candidates.find((node) => !/^(?:false|0|no)$/i.test(node.getAttribute('data-genius-eligible') ?? node.getAttribute('data-genius') ?? ''));
  return { value: !!badge, nodes: badge ? [priceNode, badge] : [priceNode] };
}

export function readProductSnapshot(document: Document, url: string) {
  const product: ProductSnapshot = { productId: productIdFromUrl(url) ?? '', url,
    title: null, imageUrl: null, priceRon: null, sellerName: null, isEmagSeller: null,
    otherOfferCount: null, brandName: null, breadcrumbs: null, categoryLeafId: null, lowestOtherOfferRon: null,
    pagePrice: null, isGenius: null, reviewActivity: null, productRating: null, newOfferSellers: null, lowestNewOffer: null,
    offersCollapsed: null, offerDrawerLoaded: null, refurbishedOffer: null,
    voucher: null, sources: {}, missingFields: [], capturedAt: Date.now() };
  const market = emagMarketFromUrl(url) ?? 'RO';
  const currency = marketCurrencies[market];
  const evidence: Partial<Record<ProductDataField, Node[]>> = {};
  const setField = <Field extends ProductDataField>(field: Field, value: ProductSnapshot[Field], source: string, nodes: Node[] = []) => {
    if (product[field] === null && value !== null) {
      product[field] = value;
      product.sources[field] = source;
      evidence[field] = nodes;
    }
  };

  for (const node of findProductNodes(document, productSelectors.title, url)) {
    setField('title', cleanText(node.textContent), 'dom:title', [node, ...node.childNodes]);
  }
  const prices = findProductNodes(document, productSelectors.price, url).filter((node) => !offerKind(node));
  for (const node of prices) {
    const price = parseElementPrice(node, currency);
    if (!price || (price.currency !== currency && !(market === 'BG' && price.currency === 'BGN'))) continue;
    setField('pagePrice', price, 'dom:price', [node, ...node.childNodes]);
    // 利润试算直接使用页面币种，不转换本地商品价格。
    if (market === 'RO') setField('priceRon', price.amount, 'dom:price', evidence.pagePrice);
    if (!node.matches('meta, link') || node.closest(buyBoxSelector)) {
      const genius = readGenius(node);
      setField('isGenius', genius.value, 'dom:genius', genius.nodes);
    }
    break;
  }
  const isHungarian = market === 'HU';
  const sellerSelectors = isHungarian ? [productSelectors.vendorLink, ...productSelectors.seller] : productSelectors.seller;
  for (const node of findProductNodes(document, sellerSelectors, url)) {
    if (offerKind(node)) continue;
    const sellerName = domSeller(node, isHungarian);
    if (!sellerName) continue;
    setField('sellerName', sellerName, 'dom:seller', [node, ...node.childNodes]);
    break;
  }
  product.isEmagSeller = product.sellerName === null ? null : /^emag$/i.test(product.sellerName.trim());
  const offers = readProductOffers(document, url, product.pagePrice?.currency ?? currency, product.sellerName);
  const pageOfferCount = offers.mixed ? null : readPageOtherOfferCount(document, url);
  const hasUnparsedCollapsedOffers = !!offers.collapsed && !offers.drawerLoaded && pageOfferCount !== null;
  const offerCount = hasUnparsedCollapsedOffers
    ? pageOfferCount
    : offers.count?.value ?? pageOfferCount;
  if (offerCount !== null) {
    const usesPageCount = hasUnparsedCollapsedOffers || offers.count === null;
    const nodes = usesPageCount
      ? [...(offers.count?.nodes ?? []), ...[...document.querySelectorAll('script:not([src])')].filter((script) => (script.textContent ?? '').includes('EM.multiple_offers_count'))]
      : offers.count?.nodes ?? [];
    const source = hasUnparsedCollapsedOffers ? 'page-data:collapsed-offers'
      : usesPageCount ? 'page-data:other-offers' : 'dom:visible-offer-sellers';
    setField('otherOfferCount', offerCount, source, nodes);
  }
  const primaryPrice = product.pagePrice ?? (market === 'RO' && product.priceRon !== null
    ? { amount: product.priceRon, currency: 'RON' as const } : null);
  const offerSellers: EmagOfferSeller[] = [...(offers.sellers?.value ?? [])];
  if (product.sellerName) {
    const primaryKey = sellerLabel(product.sellerName)?.toLocaleLowerCase();
    const primaryIndex = primaryKey
      ? offerSellers.findIndex((seller) => sellerLabel(seller.name)?.toLocaleLowerCase() === primaryKey) : -1;
    if (primaryIndex >= 0) {
      const existing = offerSellers[primaryIndex];
      const prices = [existing.price, primaryPrice].filter((price): price is NonNullable<typeof price> => price !== null);
      const primaryOfferPrice = prices.sort((left, right) => left.amount - right.amount)[0] ?? null;
      offerSellers[primaryIndex] = { ...existing, name: product.sellerName, price: primaryOfferPrice, sellerType: 'primary' };
    } else {
      offerSellers.push({ name: product.sellerName, price: primaryPrice, delivery: null, sellerType: 'primary' });
    }
  }
  const mainSellerKey = sellerLabel(product.sellerName)?.toLocaleLowerCase();
  const mergedSellers = offerSellers.map((seller) => ({
    ...seller,
    sellerType: seller.sellerType ?? (mainSellerKey && sellerLabel(seller.name)?.toLocaleLowerCase() === mainSellerKey
      ? 'primary' as const : 'third-party' as const),
  })).sort((left, right) => (left.price?.amount ?? Number.POSITIVE_INFINITY) - (right.price?.amount ?? Number.POSITIVE_INFINITY));
  if (mergedSellers.length) {
    setField('newOfferSellers', mergedSellers, 'dom:other-offers', [
      ...(offers.sellers?.nodes ?? []), ...(evidence.sellerName ?? []), ...(evidence.pagePrice ?? []),
    ]);
  }
  if (offers.collapsed) setField('offersCollapsed', offers.collapsed.value, 'dom:collapsed-offers', offers.collapsed.nodes);
  if (offers.drawerLoaded) setField('offerDrawerLoaded', offers.drawerLoaded.value, 'dom:expanded-offers', offers.drawerLoaded.nodes);
  const candidatePrices = [...mergedSellers.flatMap((seller) => seller.price ? [seller.price] : []),
    ...(offers.lowestNew ? [offers.lowestNew.value] : []), ...(primaryPrice ? [primaryPrice] : [])];
  const preferredCurrency = primaryPrice?.currency ?? currency;
  const lowestNewOffer = candidatePrices.filter((price) => price.currency === preferredCurrency)
    .sort((left, right) => left.amount - right.amount)[0] ?? null;
  if (lowestNewOffer) {
    setField('lowestNewOffer', lowestNewOffer, 'dom:other-offers-price', offers.lowestNew?.nodes ?? evidence.pagePrice ?? []);
    if (market === 'RO' && lowestNewOffer.currency === 'RON') {
      setField('lowestOtherOfferRon', lowestNewOffer.amount, 'dom:other-offers-price', offers.lowestNew?.nodes ?? evidence.pagePrice ?? []);
    }
  }
  if (offers.refurbished) setField('refurbishedOffer', offers.refurbished.value, 'dom:refurbished', offers.refurbished.nodes);
  const reviews = readReviewActivity(document, url, market, product.capturedAt);
  if (reviews.nodes.length) setField('reviewActivity', reviews.value, 'dom:reviews', reviews.nodes);
  const metadata = readProductMetadata(document, url);
  setField('brandName', metadata.brandName, 'dom:brand', metadata.evidence.brandName);
  setField('breadcrumbs', metadata.breadcrumbs, 'dom:breadcrumbs', metadata.evidence.breadcrumbs);
  setField('categoryLeafId', metadata.categoryLeafId, metadata.categoryLeafId === null ? 'missing:category-id' : 'page-data:category-id', metadata.evidence.categoryLeafId);
  const voucher = readProductVoucher(document, url);
  if (voucher) setField('voucher', voucher.value, 'dom:voucher', [voucher.node, ...voucher.node.childNodes]);

  const structured = findStructuredProduct(document, url);
  const rating = readProductRating(document, structured);
  if (rating.value) setField('productRating', rating.value, rating.nodes.length ? 'dom:product-rating' : 'jsonld:aggregate-rating', rating.nodes);
  const image = resolveProductImage(document, url, structured ? structuredImage(structured) : null);
  if (image) setField('imageUrl', image.url, image.source, findProductNodes(document, productSelectors.image, url, false, true).slice(0, 1));
  if (structured) {
    const brand = structured.brand;
    const brandName = typeof brand === 'string' ? brand : brand && typeof brand === 'object' && 'name' in brand && typeof brand.name === 'string' ? brand.name : null;
    setField('brandName', cleanText(brandName), 'jsonld:brand');
    const offer = currentStructuredOffer(structured, url);
    setField('title', typeof structured.name === 'string' ? cleanText(structured.name) : null, 'jsonld:name');
    const offerPrice = structuredPrice(offer, currency);
    const offerSeller = structuredSeller(offer);
    // 结构化报价必须与已读取的购买框一致，避免拼接现价与旧销售方。
    const currentPrice = product.pagePrice;
    const consistent = (!currentPrice || (currentPrice.amount === offerPrice?.amount && currentPrice.currency === offerPrice.currency))
      && (product.sellerName === null || product.sellerName === offerSeller);
    if (consistent) {
      setField('pagePrice', offerPrice, 'jsonld:offers.price');
      if (market === 'RO') setField('priceRon', offerPrice?.amount ?? null, 'jsonld:offers.price');
      setField('sellerName', offerSeller, 'jsonld:offers.seller');
    }
  }
  product.isEmagSeller = product.sellerName === null ? null : /^emag$/i.test(product.sellerName.trim());
  product.missingFields = missingProductFields(product);
  return { product, evidence };
}
