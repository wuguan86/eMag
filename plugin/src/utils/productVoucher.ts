import { buyBoxSelector, findProductNodes, isCurrentProductNode } from './selectors';
import { offerKind } from './productOffers';
import { parseVoucherLabel } from './voucher';

const pricingScope = `:is(${buyBoxSelector})`;
const dedicatedVoucher = '[data-product-voucher], [data-voucher-label], .product-voucher, [data-source="voucher_badge"], .vcr-voucher-placeholder';
const voucherSelectors = [
  dedicatedVoucher,
  `${pricingScope} :is([class*="voucher" i], [class*="coupon" i], .badge, [data-promotion-label])`,
  `${pricingScope} :is(span, p, div, a)`,
  pricingScope,
];
const excludedVoucherText = 'script, style, template, button, [role="button"], #other-offers, [data-other-offers], .other-offers, .product-other-offers';

export function readProductVoucher(document: Document, url: string) {
  type VoucherEvidence = { value: NonNullable<ReturnType<typeof parseVoucherLabel>>; node: Element };
  let best: VoucherEvidence | null = null;
  for (const node of new Set(findProductNodes(document, voucherSelectors, url))) {
    if (node.closest(excludedVoucherText) || offerKind(node)) continue;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    let previousBlock: Element | null = null;
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (!parent || parent.closest(excludedVoucherText) || !isCurrentProductNode(parent) || offerKind(parent)) continue;
      const linkText = parent.closest('a')?.textContent?.trim() ?? '';
      if (/^salveaz[ăa]\s+voucher(?:ul)?$/i.test(linkText)) continue;
      // 保留段落间隔，同时保持价格整数和上标小数相连。
      const block = parent.closest('div, p, li');
      if (block !== previousBlock) parts.push(' ');
      parts.push(walker.currentNode.textContent ?? '');
      previousBlock = block;
    }
    const text = node.getAttribute('data-voucher-label') || node.getAttribute('data-promotion-label') || '';
    const content = parts.join('');
    const combined = text && !content.includes(text) ? `${text} ${content}` : content;
    const explicitVoucher = node.matches(dedicatedVoucher) || /voucher|coupon/i.test(node.getAttribute('class') ?? '');
    const value = parseVoucherLabel(combined, explicitVoucher) ?? parseVoucherLabel(content, explicitVoucher) ?? parseVoucherLabel(text, explicitVoucher);
    if (!value) continue;
    // 同一购买框可把折扣标题和券后价拆成相邻节点，合并后统一解析门槛。
    if (value.discountedPriceRon !== undefined) {
      const related = best && best.node.parentElement === node.parentElement ? best.value : null;
      const combinedOffer = !value.discount && related?.discount ? parseVoucherLabel(`${related.label} ${value.label}`) : null;
      return { value: combinedOffer?.discount ? combinedOffer : value, node };
    }
    if (!best || (value.discount && !best.value.discount)) best = { value, node };
  }
  return best;
}
