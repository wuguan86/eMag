import type { ProductVoucher } from '../types';
import { parseRonPrice } from './price';

const voucherMarker = /\b(?:voucher\w*|cupon\w*|kupon\w*|cod\s+promo\w*)\b|(?:ваучер|купон|промокод)|\breducere\s+(?:la|in)\s+comenzi\b/iu;
const conditionalMarker = /\b(?:minim\w*|cel putin|peste|prag\w*|comenzi\s+de|comanda\s+de|minimum|over|at least|above|legalabb|felett)\b|(?:над|поне|минимум)\s+\d/iu;
const amountPattern = '(?:\\d{1,3}(?:[ .]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?';
const voucherPriceMarker = /(?:ron|lei)\s+cu\s+voucher\w*\b/i;
const voucherPricePattern = new RegExp(`(?<![\\d.,+−-])(${amountPattern})\\s*(?:ron|lei)\\s+cu\\s+voucher\\w*\\b`, 'i');
const thresholdPattern = new RegExp(`(?:\\b(?:comenzi|comanda)\\s+de\\s+)?\\b(minim(?:um|a)?|cel putin|peste|at least|over|above)\\s+(${amountPattern})\\s*(?:ron|lei)\\b`, 'i');
const fixedDiscountPattern = new RegExp(`(${amountPattern})\\s*(?:ron|lei)\\b`, 'gi');

export function formatVoucherSummary({ discount }: ProductVoucher): string {
  if (!discount) return '存在促销券';
  const amount = discount.kind === 'percent' ? `${discount.amount}%` : `${discount.amount} RON`;
  const threshold = discount.minimumRon === undefined ? '' : ` · 满 ${discount.minimumRon} RON 可用`;
  return `促销券 -${amount}${threshold}`;
}

export function parseVoucherLabel(text: string, explicitVoucher = false): ProductVoucher | null {
  const label = text.replace(/\s+/g, ' ').trim();
  if (!label || label.length > 300) return null;
  const normalized = label.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!explicitVoucher && !voucherMarker.test(normalized)) return null;
  const voucher: ProductVoucher = { label, discount: null };
  let offerTerms = normalized;
  // “Lei cu voucher”标注的是应用券后的售价，不能作为固定优惠额扣减。
  if (voucherPriceMarker.test(normalized)) {
    const pagePrice = voucherPricePattern.exec(normalized);
    if (!pagePrice) return voucher;
    const discountedPriceRon = parseRonPrice(pagePrice[1]);
    if (discountedPriceRon === null || discountedPriceRon <= 0) return voucher;
    voucher.discountedPriceRon = discountedPriceRon;
    offerTerms = normalized.replace(pagePrice[0], ' ');
  }
  // 上限、折扣区间和多买条件无法凭一件商品的售价换算。
  if (/\b(?:pana la|up to|maximum|maxim|in limita|inapoi|cashback|intre|between|sau|or)\b|(?:до|между)\s+\d|\b\d+\s*(?:bucati|produse|items)\b|\d+\s*[-–—]\s*\d+\s*%/i.test(offerTerms)) return voucher;
  const threshold = thresholdPattern.exec(offerTerms);
  const minimumRon = threshold ? parseRonPrice(threshold[2]) : null;
  if (conditionalMarker.test(offerTerms) && (minimumRon === null || minimumRon <= 0)) return voucher;
  const discountLabel = threshold ? offerTerms.replace(threshold[0], '') : offerTerms;
  const percent = [...new Set([...discountLabel.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((match) => Number(match[1].replace(',', '.'))))];
  const fixed = voucher.discountedPriceRon === undefined ? [...discountLabel.matchAll(fixedDiscountPattern)] : [];
  if (percent.length + fixed.length !== 1) return voucher;
  const kind = percent.length ? 'percent' : 'fixed';
  const amount = percent.length ? percent[0] : parseRonPrice(fixed[0][1]);
  if (amount === null || !Number.isFinite(amount) || amount <= 0 || (kind === 'percent' && amount > 100)) return voucher;
  voucher.discount = {
    kind, amount, ...(minimumRon === null ? {} : { minimumRon }),
    ...(threshold && /^(?:peste|over|above)$/.test(threshold[1]) ? { aboveMinimum: true } : {}),
  };
  return voucher;
}

export function resolveVoucherPriceRon(basePriceRon: number | null, voucher: ProductVoucher | null): number | null {
  const pagePrice = voucher?.discountedPriceRon;
  if (pagePrice !== undefined && Number.isFinite(pagePrice) && pagePrice > 0) return pagePrice;
  const discount = voucher?.discount;
  if (basePriceRon === null || !Number.isFinite(basePriceRon) || basePriceRon <= 0 ||
    !discount || !Number.isFinite(discount.amount) || discount.amount <= 0) return null;
  if (discount.minimumRon !== undefined &&
    (!Number.isFinite(discount.minimumRon) || discount.minimumRon < 0 || basePriceRon < discount.minimumRon ||
      (discount.aboveMinimum && basePriceRon === discount.minimumRon))) return null;
  const discounted = discount.kind === 'percent'
    ? basePriceRon * (1 - discount.amount / 100) : basePriceRon - discount.amount;
  const cents = Math.round((discounted + Number.EPSILON) * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents / 100 < basePriceRon ? cents / 100 : null;
}
