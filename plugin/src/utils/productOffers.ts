import type { EmagCurrency, EmagOfferSeller, EmagPrice } from '../types';
import { emagCurrencyPattern, parseElementPrice, parseEmagPrice } from './price';
import { buyBoxSelector, findProductNodes, isCurrentProductNode, newOfferSection, offerRowSelector, productSelectors, refurbishedSection } from './selectors';
import { productIdFromUrl } from './structuredProduct';

type OfferKind = 'new' | 'refurbished' | 'used';
type OfferEvidence<T> = { value: T; nodes: Node[] };

const headings = 'h2, h3, h4, [role="heading"]';
const controls = 'a[href], button[data-target], button[data-bs-target], button[data-on-click], .other-offers-view-all, [aria-controls]';
const conditions = '[itemprop="itemCondition"], [data-offer-condition], [data-condition], .offer-condition, .product-condition';
const primaryOffer = '[data-main-offer="true"], [data-current-offer="true"], .main-offer';
const originalPrice = 'del, s, [class*="old-price" i], [data-price-type="original"], [data-price-label="NOU"], [class*="voucher" i], [class*="difference" i], [class*="monthly-payment" i], [class*="installment" i]';
const rows = offerRowSelector + ', .offer-card, .seller-offer, [data-seller-id], tr, li';
const sellers = '[data-offer-seller], [data-seller-name], .offer-seller-name, .seller-name, [itemprop="seller"], .offer-seller, .product-seller a, a[href*="/v?"], a[href$="/v"]';
const delivery = '[data-fulfillment], [data-delivery-label], [data-fbe], .offer-delivery, .delivery-info, .delivery-label, .shipping-info, .offer-shipping, .label-fbe, [data-test*="fulfillment"]';
const priceSelectors = [...productSelectors.price, '[data-offer-price]', '.offer-price', '[data-price]', '[data-test="offer-price"]',
  `${newOfferSection} [class*="price" i]:not([class*="old-price" i])`,
  '[class*="resigilat" i] [class*="price" i]', '[class*="resigilate" i] [class*="price" i]', '[data-resigilate] [class*="price" i]'];
const refurbishedWords = /resigilat|resealed|open[-\s]?box|refurbished|разопакован|преопакован|felbontott|újracsomagolt|újracsomagolva/iu;
const allOffersButton = /vezi toate ofertele|show all offers|see all offers|покажи всички оферти|összes ajánlat megtekintése/iu;
const usedWords = /usedcondition|\bused\b|second[-\s]?hand|secondhand|folosit|utilizat|употребяван|használt/iu;
const newHeading = /^(?:alte (?:\d+ )?oferte|alta ofert[aă]|oferte de la al[tț]i|други оферти|други предложения|оферти от други|további ajánlatok|egyéb ajánlatok|más ajánlatok|other offers)\b|^(?:други (?:оферти|предложения)|оферти от други|(?:további|egyéb|más) ajánlatok)/iu;
const noNewOffers = /nu (?:exist[aă]|sunt) alte oferte|f[aă]r[aă] alte oferte|няма други (?:оферти|предложения)|nincs (?:további|más) ajánlat|no other offers/iu;
const noRefurbishedOffers = /nu (?:exist[aă]|sunt) (?:produse |oferte )?resigilat|f[aă]r[aă] (?:produse |oferte )?resigilat|няма (?:разопакован|преопакован)|nincs (?:felbontott|újracsomagolt)|no (?:refurbished|open.box)/iu;
const resigilatePurchase = /^cump[aă]r[aă]\s+resigilat(?:e)?$/iu;
const offerDrawerTitle = /^alte\s+oferte$/iu;
const offerDrawer = '[role="dialog"], [aria-modal="true"], aside, [class*="drawer" i], [class*="offcanvas" i], [class*="modal" i], [class*="side-panel" i]';
const drawerPriceSelectors = '[data-offer-price], [data-price], [itemprop="price"], .product-new-price, .offer-price, [class*="price" i]';
const drawerSellerSelectors = '[data-offer-seller], [data-seller-name], [itemprop="seller"], .seller-name, [class*="seller-name" i], a[href*="/v?"], strong';
const offerAmount = new RegExp(
  String.raw`(?:^|[\s:])(\d[\d.,\u00a0\u202f ]*?)\s*(${emagCurrencyPattern})(?=$|[\s),;])`, 'iu',
);
const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || null;

function labelKind(text: string): OfferKind | null {
  if (refurbishedWords.test(text)) return 'refurbished';
  return newHeading.test(text) ? 'new' : null;
}

function structuralKind(node: Element): OfferKind | null {
  if (node.matches(refurbishedSection) && isRefurbishedCard(node)) return 'refurbished';
  const condition = node.matches(conditions) ? node : node.matches(rows) ? node.querySelector(conditions) : null;
  const conditionText = condition && (condition.getAttribute('data-offer-condition') ?? condition.getAttribute('data-condition')
    ?? condition.getAttribute('content') ?? condition.getAttribute('href') ?? condition.textContent ?? '');
  if (conditionText && refurbishedWords.test(conditionText)) return 'refurbished';
  if (conditionText && usedWords.test(conditionText)) return 'used';
  if (node.matches(newOfferSection)) return 'new';
  return null;
}

function isRefurbishedCard(node: Element) {
  const label = [...node.querySelectorAll('span, small, strong, a, [role="heading"]')]
    .some((candidate) => /^resigilate?$|^produse resigilate$/iu.test(clean(candidate.textContent) ?? ''));
  const purchaseButton = [...node.querySelectorAll('a, button, [role="button"]')]
    .some((candidate) => resigilatePurchase.test(clean(candidate.textContent) ?? ''));
  const explicitCard = node.matches('#resigilate, [id*="resigilat" i], [id*="resealed" i], [data-resigilate], [data-resealed], [data-refurbished-offers], [class*="resigilate" i], [class*="resigilat" i], [class*="resealed" i]');
  return purchaseButton || (explicitCard && node.textContent.length < 4000
    && (label || noRefurbishedOffers.test(node.textContent)));
}

export function offerKind(node: Element): OfferKind | null {
  let newScope = false;
  for (let ancestor: Element | null = node; ancestor && !ancestor.matches('body, html, main'); ancestor = ancestor.parentElement) {
    const explicit = structuralKind(ancestor);
    if (explicit === 'refurbished' && (isRefurbishedCard(ancestor) || ancestor.matches(conditions) || !!ancestor.querySelector(conditions))) return explicit;
    if (explicit === 'used') return explicit;
    if (explicit === 'new') newScope = true;
    // 改版后可能只剩区块标题。取同层最近的标题，避免把相邻区块的报价归到一起。
    const previous = ancestor.previousElementSibling;
    const adjacentHeading = previous?.matches(headings) ? previous : previous?.matches('header') ? previous.querySelector(headings) : null;
    const ownHeading = ancestor.matches('section, article, [role="region"], fieldset') ? ancestor.querySelector(':scope > :is(h2,h3,h4,legend), :scope > header > :is(h2,h3,h4)') : null;
    const heading = adjacentHeading ?? ownHeading;
    const labeled = heading && isCurrentProductNode(heading) ? labelKind(clean(heading.textContent) ?? '') : null;
    if (labeled === 'refurbished') return labeled;
    if (labeled === 'new') newScope = true;
  }
  return newScope ? 'new' : null;
}

function controlKind(node: Element, url: string): OfferKind | null {
  const href = node.getAttribute('href');
  const text = clean(node.textContent) ?? '';
  if (href && !href.startsWith('#')) {
    try {
      const target = new URL(href, url);
      if (target.origin !== new URL(url).origin || productIdFromUrl(target.href)?.toUpperCase() !== productIdFromUrl(url)?.toUpperCase()) return null;
    } catch { return null; }
  }
  const target = [href?.split('#')[1], node.getAttribute('aria-controls'), node.getAttribute('data-target'), node.getAttribute('data-bs-target')].join(' ');
  if (refurbishedWords.test(target)) return 'refurbished';
  if (refurbishedWords.test(text)) return node.closest(buyBoxSelector) || offerKind(node) === 'refurbished' ? 'refurbished' : null;
  return /other[-_]offers|multiple[-_]offers/i.test(target) || (target.trim() && newHeading.test(text))
    || allOffersButton.test(text) ? 'new' : null;
}

function isOriginalOfferPrice(node: Element) {
  if (node.closest(originalPrice)) return true;
  const siblings = node.parentElement ? [...node.parentElement.childNodes] : [];
  const previous = siblings.slice(0, siblings.indexOf(node)).map((sibling) => sibling.textContent ?? '').join(' ');
  return /(?:NOU|Diferen[tț][aă]|Voucher|Rate lunare de la)\s*:?\s*$/iu.test(previous.trim());
}

function scopedText(element: Element, kind: OfferKind) {
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  const parts: { node: Node; start: number; end: number }[] = [];
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!parent || !isCurrentProductNode(parent) || parent.closest('script, style')) continue;
    const scope = offerKind(parent);
    if (scope && scope !== kind) continue;
    const start = text.length;
    text += node.textContent ?? '';
    parts.push({ node, start, end: text.length });
  }
  return { text, nodesFor: (match: RegExpExecArray) => parts.filter((part) =>
    part.end > match.index && part.start < match.index + match[0].length).map((part) => part.node) };
}

function readCount(root: Element, text: string): number | null {
  const count = root.getAttribute('data-new-offer-count') ?? root.getAttribute('data-offer-count')
    ?? /alte\s+(\d+)\s+oferte|(\d+)\s+(?:alte\s+)?oferte|\b(?:alte oferte|other offers|други оферти|további ajánlatok|egyéb ajánlatok)\s*\(\s*(\d+)/iu.exec(text)?.slice(1).find(Boolean)
    ?? /(\d+)\s+(?:други\s+оферти|(?:további|egyéb)\s+ajánlat|other offers)/iu.exec(text)?.[1];
  if (count && /^\d+$/.test(count) && Number.isSafeInteger(Number(count))) return Number(count);
  return noNewOffers.test(text) ? 0 : null;
}

function lowestPrice(prices: OfferEvidence<EmagPrice>[], currency: EmagCurrency) {
  const preferred = prices.some(({ value }) => value.currency === currency) ? currency : prices[0]?.value.currency;
  return prices.filter(({ value }) => value.currency === preferred).reduce<OfferEvidence<EmagPrice> | null>(
    (lowest, price) => lowest && lowest.value.amount <= price.value.amount ? lowest : price, null);
}

function readSeller(row: Element, price: EmagPrice | null): EmagOfferSeller {
  const nodes = [row, ...row.querySelectorAll(sellers)].filter((node) => node.matches(sellers) && isCurrentProductNode(node));
  const name = nodes.map((node) => sellerLabel(clean(node.getAttribute('data-offer-seller') || node.getAttribute('data-seller-name')
    || node.querySelector('[itemprop="name"]')?.getAttribute('content') || node.querySelector('[itemprop="name"]')?.textContent
    || node.getAttribute('content') || node.textContent))).find(Boolean) ?? null;
  const labels = [...(row.matches(delivery) ? [row] : []), ...row.querySelectorAll(delivery)].filter((node) => isCurrentProductNode(node));
  const deliveryText = labels.map((node) => {
    const fbe = node.getAttribute('data-fbe');
    return clean(node.getAttribute('data-delivery-label') || node.getAttribute('data-fulfillment')
      || (node.matches('.label-fbe') || (fbe !== null && fbe !== 'false' && fbe !== '0') ? 'FBE' : null)
      || node.getAttribute('aria-label') || node.getAttribute('title') || node.textContent);
  }).filter(Boolean);
  return { name, price, delivery: [...new Set(deliveryText)].join(' · ') || null };
}

export function sellerLabel(value: string | null) {
  return value?.replace(/\s+\d(?:[.,]\d+)?\s*(?:[★⭐]|(?:stele|stars?))?$/iu, '').trim() || null;
}

function normalizeSellerName(value: string | null) {
  return sellerLabel(value)?.toLocaleLowerCase() ?? '';
}

function offerSellerRow(priceNode: Element, offerArea: Element | null): Element | null {
  if (!offerArea) return null;
  const explicitRow = priceNode.closest(rows);
  if (explicitRow && offerArea.contains(explicitRow)) return explicitRow;
  for (let row = priceNode.parentElement; row && row !== offerArea; row = row.parentElement) {
    if (row.querySelector(sellers)) return row;
  }
  return null;
}

function drawerSellerName(row: Element) {
  const candidates = [...row.querySelectorAll(drawerSellerSelectors)].map((node) => {
    const source = node.getAttribute('data-offer-seller') || node.getAttribute('data-seller-name')
      || node.querySelector('[itemprop="name"]')?.getAttribute('content') || node.querySelector('[itemprop="name"]')?.textContent
      || node.getAttribute('content') || node.textContent;
    return sellerLabel(clean(source));
  });
  return candidates.find((name) => !!name && /\p{L}/u.test(name) && name.length < 100) ?? null;
}

function drawerDelivery(row: Element) {
  const labels = [...row.querySelectorAll('li, span, p, div')].map((node) => clean(node.textContent))
    .filter((text): text is string => !!text && /easybox|locker|fbe|livrare standard|livrat/iu.test(text));
  return [...new Set(labels)].sort((left, right) => left.length - right.length)[0] ?? null;
}

function readExpandedOfferDrawer(document: Document, currency: EmagCurrency) {
  const dialogs = new Set<Element>();
  const drawerHeadings: Element[] = [];
  for (const heading of document.querySelectorAll('h1, h2, h3, h4, [role="heading"]')) {
    if (!offerDrawerTitle.test(clean(heading.textContent) ?? '')) continue;
    drawerHeadings.push(heading);
    const dialog = heading.closest(offerDrawer);
    if (dialog) dialogs.add(dialog);
  }
  const entries = new Map<string, { seller: EmagOfferSeller; row: Element; price: EmagPrice }>();
  const evidence: Node[] = [];
  for (const dialog of dialogs) {
    for (const priceNode of dialog.querySelectorAll(drawerPriceSelectors)) {
      if (priceNode.closest('del, s, [hidden], [aria-hidden="true"], [class*="old-price" i], [class*="voucher" i], [class*="monthly-payment" i], [class*="installment" i]')) continue;
      const price = parseElementPrice(priceNode, currency);
      if (!price || price.amount <= 0) continue;
      let row: Element | null = priceNode.parentElement;
      while (row && row !== dialog && !drawerSellerName(row)) row = row.parentElement;
      if (!row || row === dialog) continue;
      const name = drawerSellerName(row);
      if (!name) continue;
      const key = normalizeSellerName(name);
      const previous = entries.get(key);
      if (!previous || (previous.price.currency === price.currency && price.amount < previous.price.amount)) {
        entries.set(key, { seller: { name, price, delivery: drawerDelivery(row) }, row, price });
      }
      evidence.push(row, priceNode);
    }
  }
  const parsedEntries = [...entries.values()];
  return { entries: parsedEntries, loaded: dialogs.size > 0 && parsedEntries.length > 0, nodes: [...new Set([...drawerHeadings, ...evidence])] };
}

export function readProductOffers(document: Document, url: string, currency: EmagCurrency, primarySellerName: string | null = null) {
  const labelledCards = new Set<Element>();
  for (const label of document.querySelectorAll('span, small, strong, a, [role="heading"]')) {
    if (!isCurrentProductNode(label) || !/^resigilate?$|^produse resigilate$/iu.test(clean(label.textContent) ?? '')) continue;
    for (let card = label.parentElement, depth = 0; card && depth < 6; card = card.parentElement, depth++) {
      if (card.querySelector(priceSelectors.join(',')) && isRefurbishedCard(card)) { labelledCards.add(card); break; }
    }
  }
  for (const button of document.querySelectorAll('a, button, [role="button"]')) {
    if (!resigilatePurchase.test(clean(button.textContent) ?? '')) continue;
    const card = button.closest('article, section, [role="region"], [class*="card" i], [class*="resigilat" i], [data-resigilate], [data-resealed]')
      ?? button.parentElement;
    if (card && card.querySelector(priceSelectors.join(','))) labelledCards.add(card);
  }
  const offerAreas = new Set<Element>();
  for (const root of findProductNodes(document, [newOfferSection], url, true)) {
    if (root.querySelector(priceSelectors.join(',')) && root.querySelector(sellers)) offerAreas.add(root);
  }
  for (const heading of document.querySelectorAll(headings)) {
    if (!newHeading.test(clean(heading.textContent) ?? '')) continue;
    for (let area = heading.parentElement, depth = 0; area && depth < 5; area = area.parentElement, depth++) {
      if (area.textContent.length > 12_000) break;
      if (area.querySelector(priceSelectors.join(',')) && area.querySelector(sellers)) {
        offerAreas.add(area);
        break;
      }
    }
  }
  const kindFor = (node: Element): OfferKind | null => {
    const card = [...labelledCards].find((candidate) => candidate === node || candidate.contains(node));
    if (card) return 'refurbished';
    const kind = offerKind(node);
    if (kind === 'refurbished' || kind === 'used') return kind;
    return [...offerAreas].some((area) => area === node || area.contains(node)) ? 'new' : kind;
  };
  const priceNodes = findProductNodes(document, priceSelectors, url, true).filter((node) => !node.closest(primaryOffer));
  const prices = { new: [] as OfferEvidence<EmagPrice>[], refurbished: [] as OfferEvidence<EmagPrice>[] };
  const newRows = new Map<Element, OfferEvidence<EmagPrice>[]>();
  const refurbishedNodes = new Set<Element>();
  let count: OfferEvidence<number> | null = null;
  let noRefurbished = false;
  let mixed = false;
  let collapsed: Element | null = null;

  for (const node of priceNodes) {
    const kind = kindFor(node);
    if (!kind || kind === 'used') continue;
    const value = parseElementPrice(node, currency);
    if (!value || value.amount <= 0 || (kind === 'refurbished' && isOriginalOfferPrice(node))) continue;
    const price = { value, nodes: [node] };
    prices[kind].push(price);
    if (kind === 'refurbished') refurbishedNodes.add(node);
    else {
      const area = [...offerAreas].find((candidate) => candidate.contains(node)) ?? null;
      const row = offerSellerRow(node, area);
      if (row) newRows.set(row, [...(newRows.get(row) ?? []), price]);
    }
  }

  const scopes = findProductNodes(document, [newOfferSection, refurbishedSection, headings, controls], url, true);
  for (const root of scopes) {
    const isControl = root.matches(controls);
    const kind = isControl ? controlKind(root, url)
      : root.matches(headings) ? labelKind(clean(root.textContent) ?? '') : kindFor(root);
    if (!kind || kind === 'used') continue;
    if (kind === 'new' && isControl && allOffersButton.test(clean(root.textContent) ?? '')) collapsed ??= root;
    const direct = root.matches(newOfferSection + ', ' + refurbishedSection) || isControl || root.matches(headings);
    if (!direct) continue;
    const { text, nodesFor } = scopedText(root, kind);
    const containsNonNew = kind === 'new' && (refurbishedWords.test(text) || usedWords.test(text)
      || [...root.querySelectorAll(refurbishedSection + ', ' + conditions + ', ' + headings)]
        .some((node) => structuralKind(node) === 'used' || labelKind(clean(node.textContent) ?? '') === 'refurbished'
          || structuralKind(node) === 'refurbished'));
    if (containsNonNew) { mixed = true; continue; }
    if (kind === 'new') {
      const value = readCount(root, text);
      if (value !== null && (!count || root.hasAttribute('data-new-offer-count'))) count = { value, nodes: [root] };
    } else if (noRefurbishedOffers.test(text)) {
      noRefurbished = true;
      refurbishedNodes.add(root);
      continue;
    } else if (text.trim() || root.hasAttribute('data-resealed') || root.hasAttribute('data-resigilate')) {
      refurbishedNodes.add(root);
    }
    if (!(isControl || root.matches(headings) || !root.querySelector('p, div, li, article, tr'))) continue;
    const match = offerAmount.exec(text);
    const value = match && parseEmagPrice(match[1] + match[2], currency);
    if (match && value && value.amount > 0) prices[kind].push({ value, nodes: nodesFor(match) });
  }

  for (const row of findProductNodes(document, [rows], url, true)) {
    if (kindFor(row) === 'new' && !row.closest(primaryOffer) && !newRows.has(row)
      && (row.querySelector(sellers) || row.hasAttribute('data-offer-seller'))) newRows.set(row, []);
  }
  const drawer = readExpandedOfferDrawer(document, currency);
  for (const entry of drawer.entries) prices.new.push({ value: entry.price, nodes: [entry.row] });
  const unique = new Map<string | Element, EmagOfferSeller>();
  const primarySellerKey = normalizeSellerName(primarySellerName);
  let primarySellerOffer: EmagOfferSeller | null = null;
  for (const [row, rowPrices] of newRows) {
    // 内层报价已识别时跳过复用报价类名的外层容器。
    if ([...newRows.keys()].some((candidate) => row !== candidate && row.contains(candidate))) continue;
    const seller = readSeller(row, lowestPrice(rowPrices, currency)?.value ?? null);
    if (!seller.name && !seller.price) continue;
    const key = normalizeSellerName(seller.name) || row;
    if (primarySellerKey && key === primarySellerKey) {
      if (!primarySellerOffer || (seller.price && (!primarySellerOffer.price
        || (seller.price.currency === primarySellerOffer.price.currency && seller.price.amount < primarySellerOffer.price.amount)))) {
        primarySellerOffer = seller;
      }
      continue;
    }
    const previous = unique.get(key);
    if (!previous || (seller.price && (!previous.price || (seller.price.currency === previous.price.currency
      && seller.price.amount < previous.price.amount)))) unique.set(key, seller);
  }
  for (const { seller } of drawer.entries) {
    const key = normalizeSellerName(seller.name);
    if (!key) continue;
    if (primarySellerKey && key === primarySellerKey) {
      if (!primarySellerOffer || (seller.price && (!primarySellerOffer.price
        || (seller.price.currency === primarySellerOffer.price.currency && seller.price.amount < primarySellerOffer.price.amount)))) {
        primarySellerOffer = seller;
      }
      continue;
    }
    const previous = unique.get(key);
    if (!previous || (seller.price && (!previous.price || (seller.price.currency === previous.price.currency
      && seller.price.amount < previous.price.amount)))) unique.set(key, seller);
  }
  const refurbishedPrice = lowestPrice(prices.refurbished, currency);
  const available = !!refurbishedPrice || (refurbishedNodes.size > 0 && !noRefurbished);
  const sellerEvidence = [...new Set([...newRows.keys(), ...drawer.entries.map((entry) => entry.row)])];
  const visibleSellerCount = newRows.size > 0 || drawer.entries.length > 0
    ? { value: unique.size, nodes: sellerEvidence, visibleOnly: true }
    : null;
  return {
    count: visibleSellerCount ?? count ?? (unique.size ? { value: unique.size, nodes: [...newRows.keys()], visibleOnly: true } : null),
    mixed,
    sellers: unique.size || primarySellerOffer
      ? { value: [...(primarySellerOffer ? [{ ...primarySellerOffer, sellerType: 'primary' as const }] : []),
        ...[...unique.values()].map((seller) => ({ ...seller, sellerType: 'third-party' as const }))], nodes: sellerEvidence } : null,
    lowestNew: lowestPrice(prices.new, currency),
    collapsed: collapsed ? { value: true, nodes: [collapsed] } : null,
    drawerLoaded: drawer.loaded ? { value: true, nodes: drawer.nodes } : null,
    refurbished: available || noRefurbished ? {
      value: { available, startingPrice: available ? refurbishedPrice?.value ?? null : null },
      nodes: [...refurbishedNodes, ...(refurbishedPrice?.nodes ?? [])],
    } : null,
  };
}
