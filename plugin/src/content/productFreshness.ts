import type { ProductDataField, ProductSnapshot } from '../types';
import { readProductSnapshot } from '../utils/productParser';
import { missingProductFields } from '../utils/productStatus';

interface Evidence { value: string; nodes: Node[] }

export class ProductFreshness {
  private previous: { id: string; evidence: Map<ProductDataField, Evidence> } | null = null;
  private pending = new Map<ProductDataField, Evidence>();

  reset() { this.previous = null; this.pending.clear(); }

  accept(document: Document, url: string): ProductSnapshot {
    const { product, evidence: nodes } = readProductSnapshot(document, url);
    const evidence = new Map<ProductDataField, Evidence>();
    for (const field of Object.keys(product.sources) as ProductDataField[]) {
      evidence.set(field, { value: JSON.stringify(product[field]), nodes: nodes[field] ?? [] });
    }
    if (this.previous && this.previous.id !== product.productId) {
      this.pending = new Map([...this.previous.evidence, ...this.pending]);
    }
    this.previous = { id: product.productId, evidence };
    for (const [field, previous] of this.pending) {
      const current = evidence.get(field);
      const sameNodes = current?.nodes.length === previous.nodes.length && current.nodes.every((node, index) => node === previous.nodes[index]);
      // URL 可能先于 DOM 换品。保留实际取值节点，避免把上一商品的价格、评论或报价显示在新商品上。
      const identified = /^(jsonld:|page-data:)/.test(product.sources[field] ?? '');
      if (!current || (current.value === previous.value && sameNodes && !identified)) {
        Object.assign(product, { [field]: null });
        delete product.sources[field];
      } else this.pending.delete(field);
    }
    product.missingFields = missingProductFields(product);
    product.isEmagSeller = product.sellerName === null ? null : product.isEmagSeller;
    return product;
  }
}
