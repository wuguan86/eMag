import { describe, expect, it } from 'vitest';
import { isProductUrl, parseProduct } from '../src/utils/productParser';
import { parseElementPrice, parseEmagPrice, parseRonPrice } from '../src/utils/price';
import { readProductOffers, sellerLabel } from '../src/utils/productOffers';
import capturedOtherOffers from './fixtures/emag-other-offers.html?raw';

const currentUrl = 'https://www.emag.ro/produs-curent/pd/ABC123/';
const hungarianUrl = 'https://www.emag.hu/autos-fenyszoro-kapcsolo-modul-qipuneky-fenyerzekelo-automatikus-be-kikapcsolas-funkcio-muanyag-fekete-qp0090a/pd/DZ7Y8N3BM/';
function parseMarkup(markup: string) {
  return parseProduct(new DOMParser().parseFromString(markup, 'text/html'), currentUrl);
}
function structured(data: unknown) {
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
}

describe('RON 价格', () => {
  it.each([
    ['1.234,56 Lei', 1234.56], ['1 234,56 RON', 1234.56], ['1\u00a0234,56 lei', 1234.56],
    ['1234.56', 1234.56], ['1,234.56', 1234.56], ['1.234', 1234], ['99,99', 99.99], ['0 Lei', 0],
  ])('解析 %s', (text, amount) => expect(parseRonPrice(text)).toBe(amount));
  it.each([
    ['RO', '1.692,96 Lei', 1692.96, 'RON'],
    ['RO', '1.499,99', 1499.99, 'RON'],
    ['RO', '97,00', 97, 'RON'],
    ['BG', '1.234,56 лв.', 1234.56, 'BGN'],
    ['BG', '1 234,56 BGN', 1234.56, 'BGN'],
    ['HU', '1 234 567 Ft', 1234567, 'HUF'],
    ['HU', '97,00 HUF', 97, 'HUF'],
  ] as const)('按 %s 站点的欧洲格式解析 %s', (_, text, amount, currency) => {
    expect(parseEmagPrice(text, currency)).toEqual({ amount, currency });
  });
  it('DOM 数值属性、币种覆盖和上标分值使用同一价格解析器', () => {
    const document = new DOMParser().parseFromString(
      '<div data-current-price="1.692,96" data-currency="RON"></div><p>1.499<sup>,99</sup> Lei</p>', 'text/html');
    expect(parseElementPrice(document.querySelector('div')!)).toEqual({ amount: 1692.96, currency: 'RON' });
    expect(parseElementPrice(document.querySelector('p')!)).toEqual({ amount: 1499.99, currency: 'RON' });
  });
  it.each(['', 'N/A', '-12 Lei', 'Infinity', '100 Lei 90 Lei', '12abc', '1.2.3', '10 99'])('拒绝不合法价格 %s', (text) => {
    expect(parseRonPrice(text)).toBeNull();
  });
});

describe('报价区块分类', () => {
  it('区分全新报价和退货翻新报价，不把翻新低价带入最低全新价', () => {
    const document = new DOMParser().parseFromString(`
      <section id="other-offers"><h2>Alte oferte</h2>
        <article class="offer-row"><span class="seller-name">Magazin Nou</span><p class="product-new-price">1.499,99 Lei</p><span class="offer-delivery">Livrat și facturat de seller</span></article>
        <article class="offer-row" data-condition="new"><span data-seller-name="Magazin FBE"></span><p class="product-new-price">1.692,96 Lei</p><span data-fbe="true"></span></article>
      </section>
      <section id="resigilate"><h2>Produse resigilate</h2>
        <article class="offer-row"><span class="seller-name">eMAG Resigilate</span><p class="product-new-price">97,00 Lei</p></article>
      </section>`, 'text/html');
    const result = readProductOffers(document, currentUrl, 'RON');
    expect(result.count?.value).toBe(2);
    expect(result.lowestNew?.value).toEqual({ amount: 1499.99, currency: 'RON' });
    expect(result.sellers?.value).toMatchObject([{ name: 'Magazin Nou', price: { amount: 1499.99 } }, { name: 'Magazin FBE', price: { amount: 1692.96 } }]);
    expect(result.sellers?.value[1].delivery).toMatch(/FBE/);
    expect(result.refurbished?.value).toEqual({ available: true, startingPrice: { amount: 97, currency: 'RON' } });
  });
  it('遇到无新卖家、无翻新报价或未知 DOM 时返回空值，零报价保持 0', () => {
    const document = new DOMParser().parseFromString('<div id="other-offers">Nu există alte oferte</div><section id="resigilate">Nu există produse resigilate</section>', 'text/html');
    const result = readProductOffers(document, currentUrl, 'RON');
    expect(result.count?.value).toBe(0);
    expect(result.refurbished?.value).toEqual({ available: false, startingPrice: null });
    expect(readProductOffers(new DOMParser().parseFromString('<h1>商品</h1>', 'text/html'), currentUrl, 'RON'))
      .toMatchObject({ count: null, sellers: null, lowestNew: null, refurbished: null, mixed: false });
  });
  it('不将同一报价块内的翻新商品纳入全新最低价', () => {
    const document = new DOMParser().parseFromString(`
      <section id="other-offers"><h2>Alte oferte</h2>
        <article class="offer-row" data-condition="new"><span class="seller-name">新品卖家</span><p class="product-new-price">200 Lei</p></article>
        <article class="offer-row" data-condition="refurbished"><span class="seller-name">退货翻新</span><p class="product-new-price">1 Lei</p></article>
      </section>`, 'text/html');
    const result = readProductOffers(document, currentUrl, 'RON');
    expect(result.lowestNew?.value.amount).toBe(200);
    expect(result.refurbished?.value.startingPrice?.amount).toBe(1);
  });
  it('从主报价下方 Resigilate 卡片中排除 NOU 原价并解析上标翻新售价', () => {
    const markup = `
      <div class="product-highlight"><p class="product-new-price">1.692,96 Lei</p></div>
      <section class="product-page-resigilate">
        <span class="badge">Resigilate</span>
        <div class="original">NOU <span class="offer-price">1.692<sup>,96</sup> Lei</span></div>
        <p class="product-new-price">1.499<sup>,99</sup> Lei</p>
      </section>`;
    const document = new DOMParser().parseFromString(markup, 'text/html');
    const result = readProductOffers(document, currentUrl, 'RON');
    expect(result.refurbished?.value).toEqual({ available: true, startingPrice: { amount: 1499.99, currency: 'RON' } });
    expect(result.lowestNew).toBeNull();
    expect(parseMarkup(markup).refurbishedOffer).toEqual({ available: true, startingPrice: { amount: 1499.99, currency: 'RON' } });
  });
  it('排除主报价 Rate lunare 月供，只从独立 Resigilate 卡片提取实际翻新价', () => {
    const document = new DOMParser().parseFromString(`
      <div class="product-page-pricing">
        <div class="product-highlight"><p class="product-new-price">1.692<sup>,96</sup> Lei</p>
          <div class="monthly-payment">Rate lunare de la <p class="product-new-price">97,00 Lei</p></div>
        </div>
      </div>
      <article class="offer-card product-resigilate">
        <span>Resigilate</span><div>NOU <span class="offer-price">1.692<sup>,96</sup> Lei</span></div>
        <p class="product-new-price difference">Diferență 192,97 Lei</p>
        <p class="product-new-price voucher">Voucher -15% Extra</p>
        <div class="sale-price"><p class="product-new-price">1.499<sup>,99</sup> Lei</p></div>
        <button>Cumpara Resigilat</button>
      </article>`, 'text/html');
    expect(readProductOffers(document, currentUrl, 'RON').refurbished?.value)
      .toEqual({ available: true, startingPrice: { amount: 1499.99, currency: 'RON' } });
    expect(readProductOffers(document, currentUrl, 'RON').lowestNew).toBeNull();
  });
  it('跨报价卡片按卖家名去除评分后缀去重，并保留主卖家最低价与明细', () => {
    const markup = `
      <h1 class="page-title">商品</h1>
      <div class="product-highlight"><p class="product-new-price">1.692<sup>,96</sup> Lei</p>
        <div class="product-seller">Vândut de <a>eMAG</a> 4.8★</div>
      </div>
      <section id="other-offers"><h2>Alta oferta</h2><div class="offer-grid">
        <article class="price-sort-card"><span class="offer-seller"> eMAG <span>4.8★</span></span><p class="product-new-price">1.692<sup>,96</sup> Lei</p></article>
        <article class="delivery-sort-card"><span class="offer-seller">eMAG 4.8★</span><p class="product-new-price">1.692<sup>,96</sup> Lei</p></article>
      </div></section>
      <a href="#other-offers">Vezi toate ofertele</a>
      <script>EM.url = {"path":"/produs-curent/pd/ABC123/"};
        EM.pnk="ABC123";
        EM.has_multiple_offers=true;
        EM.offers_count=2;
        EM.multiple_offers_count=1;</script>`;
    const result = parseMarkup(markup);
    expect(result).toMatchObject({ sellerName: 'eMAG', isEmagSeller: true, otherOfferCount: 1,
      lowestOtherOfferRon: 1692.96, offersCollapsed: true });
    expect(result.newOfferSellers).toMatchObject([{ name: 'eMAG', price: { amount: 1692.96, currency: 'RON' } }]);
    expect(result.newOfferSellers).toHaveLength(1);
  });
  it('使用真实 Alta oferta HTML 识别同一 eMAG 报价、页面折叠按钮和实际最低价', () => {
    const markup = `
      <h1 class="page-title">DeLonghi</h1>
      <div class="product-highlight">
        <p class="product-new-price">1.692<sup>,96</sup> Lei</p>
        <div class="product-seller">Vândut și livrat de: <a>eMAG</a> <span>4.8</span> ★</div>
      </div>
      ${capturedOtherOffers}
      <script>EM.url = {"path":"/produs-curent/pd/ABC123/"};
        EM.pnk="ABC123";
        EM.has_multiple_offers=true;
        EM.offers_count=2;
        EM.multiple_offers_count=1;</script>`;
    const product = parseMarkup(markup);
    expect(product).toMatchObject({ sellerName: 'eMAG', isEmagSeller: true, otherOfferCount: 1,
      lowestOtherOfferRon: 1692.96, offersCollapsed: true });
    expect(product.sources.otherOfferCount).toBe('page-data:collapsed-offers');
    expect(product.newOfferSellers).toHaveLength(1);
    expect(product.newOfferSellers?.[0]).toMatchObject({ name: 'eMAG', price: { amount: 1692.96, currency: 'RON' } });
  });
  it('折叠抽屉出现后增量加入 RIVI GROUP、1748.99 RON 和 Easybox 配送', () => {
    expect(sellerLabel('RIVI GROUP 5★')).toBe('RIVI GROUP');
    const document = new DOMParser().parseFromString(`
      <div class="product-highlight"><p class="product-new-price">1.692<sup>,96</sup> Lei</p>
        <div class="product-seller">Vândut de <a>eMAG</a></div>
      </div>${capturedOtherOffers}
      <script>EM.url = {"path":"/produs-curent/pd/ABC123/"};
        EM.pnk="ABC123";
        EM.has_multiple_offers=true;
        EM.offers_count=2;
        EM.multiple_offers_count=1;</script>`, 'text/html');
    const beforeOpen = parseProduct(document, currentUrl);
    expect(beforeOpen).toMatchObject({ otherOfferCount: 1, offersCollapsed: true, offerDrawerLoaded: null, lowestOtherOfferRon: 1692.96 });
    expect(beforeOpen.newOfferSellers).toMatchObject([{ name: 'eMAG', sellerType: 'primary', price: { amount: 1692.96 } }]);

    document.body.insertAdjacentHTML('beforeend', `
      <aside role="dialog" aria-modal="true"><h2>Alte oferte</h2>
        <article class="drawer-offer"><div><span>Vândut de</span><strong>RIVI GROUP 5★</strong></div>
          <ul><li>Ridicare non-stop din easybox</li></ul><div class="drawer-price">1.748<sup>,99</sup> Lei</div>
        </article>
      </aside>`);
    const afterOpen = parseProduct(document, currentUrl);
    expect(afterOpen).toMatchObject({ otherOfferCount: 1, offerDrawerLoaded: true, lowestOtherOfferRon: 1692.96 });
    expect(afterOpen.newOfferSellers).toHaveLength(2);
    expect(afterOpen.newOfferSellers?.[1]).toMatchObject({
      name: 'RIVI GROUP', sellerType: 'third-party', price: { amount: 1748.99, currency: 'RON' },
    });
    expect(afterOpen.newOfferSellers?.[1].delivery).toMatch(/easybox/i);
    expect(afterOpen.newOfferSellers?.map((seller) => seller.price?.amount)).toEqual([1692.96, 1748.99]);
  });
  it('把当前唯一主卖家和折叠的 Vezi toate ofertele 入口分别记录', () => {
    const product = parseMarkup(`
      <div class="product-highlight"><p class="product-new-price">100 Lei</p><div class="product-seller">Vândut de <a>eMAG</a></div></div>
      <a href="#other-offers">Vezi toate ofertele</a>
      <script>EM.url = {"path":"/produs-curent/pd/ABC123/"};
        EM.pnk="ABC123";
        EM.has_multiple_offers=false;
        EM.offers_count=1;
        EM.multiple_offers_count=0;</script>`);
    expect(product).toMatchObject({ otherOfferCount: 0, offersCollapsed: true, sellerName: 'eMAG' });
  });
});

describe('当前商品解析', () => {
  it('只接受 eMAG 商品页地址', () => {
    expect(isProductUrl(currentUrl)).toBe(true);
    expect(isProductUrl('https://www.emag.ro/search/pd/ABC123/')).toBe(false);
    expect(isProductUrl('https://evil.test/produs/pd/ABC123/')).toBe(false);
    expect(isProductUrl('https://www.emag.ro.evil.test/produs/pd/ABC123/')).toBe(false);
    expect(isProductUrl('javascript:alert(1)')).toBe(false);
  });
  it('读取商品总评分、总评论数和买家推荐率', () => {
    expect(parseMarkup(`
      <div class="feedback-rating-2">
        <a class="rating-text" href="#reviews-section">4.32 <span>(305 review-uri)</span></a>
        <a class="positive-reviews"><strong>81%</strong> clienti eMAG recomanda produsul</a>
      </div>`).productRating).toEqual({ score: 4.32, reviewCount: 305, recommendationPercent: 81 });
  });

  it.each(['https://www.emag.bg', 'https://emag.hu'])('支持 %s 商品页并避免把本币当作 RON', (origin) => {
    const url = `${origin}/product/pd/ABC123/`;
    const document = new DOMParser().parseFromString('<h1 class="page-title">当前商品</h1>' +
      '<p class="product-new-price" data-current-price="100">100</p><div id="other-offers">Alte 2 oferte</div>', 'text/html');
    expect(isProductUrl(url)).toBe(true);
    const product = parseProduct(document, url);
    expect(product).toMatchObject({ productId: 'ABC123', title: '当前商品', priceRon: null, lowestOtherOfferRon: null });
    expect(product.missingFields).not.toContain('priceRon');
  });

  it('读取购买框优惠券并忽略隐藏、推荐及其他报价中的优惠标签', () => {
    const unrelated = '<section class="recommendations"><span data-voucher-label="Voucher -99% Extra"></span></section>' +
      '<div id="other-offers"><span class="product-voucher">Voucher -50%</span></div>' +
      '<div hidden class="product-voucher">Voucher -30%</div>' +
      '<button data-voucher-label="Salveaza voucher">Salveaza voucher</button>';
    expect(parseMarkup(unrelated).voucher).toBeNull();
    const product = parseMarkup(unrelated + '<div class="product-highlight"><p class="product-new-price">100 Lei</p>' +
      '<span>Voucher <strong>-15%</strong> Extra</span></div>');
    expect(product.priceRon).toBe(100);
    expect(product.voucher).toEqual({ label: 'Voucher -15% Extra', discount: { kind: 'percent', amount: 15 } });
    expect(product.sources.voucher).toBe('dom:voucher');
    expect(parseMarkup('<div class="vcr-voucher-placeholder">-25 Lei</div>').voucher?.discount).toEqual({ kind: 'fixed', amount: 25 });
  });

  it.each([
    '<span data-voucher-label="Voucher -15% Extra"></span><span>1.439,02 Lei cu voucher</span>',
    '<div data-voucher-label="Voucher -15% Extra">1.439<sup>,02</sup> <span>Lei cu voucher</span></div>',
  ])('从购买框优先读取明确的券后价 %s', (offer) => {
    const product = parseMarkup('<section class="recommendations"><span class="product-voucher">100 Lei cu voucher</span></section>' +
      `<div class="product-highlight"><p class="product-new-price">1.692,96 Lei</p>${offer}</div>`);
    expect(product.priceRon).toBe(1692.96);
    expect(product.voucher).toMatchObject({ discountedPriceRon: 1439.02, discount: { kind: 'percent', amount: 15 } });
  });

  it('读取当前商品 DOM、上标小数、销售方和其他报价数量', () => {
    const product = parseMarkup(`<h1 class="page-title"> Aspirator performant </h1>
      <div class="product-highlight"><p class="product-new-price">1.234<sup>56</sup> Lei</p></div>
      <div class="product-pictures-gallery"><img src="https://images.example/item.jpg"></div>
      <div class="product-seller">Vândut de <a class="seller-name">Magazin partener</a> și livrat de <a>eMAG</a></div>
      <a href="#other-offers">Alte 7 oferte</a>`);
    expect(product).toMatchObject({ productId: 'ABC123', title: 'Aspirator performant', priceRon: 1234.56,
      sellerName: 'Magazin partener', isEmagSeller: false, otherOfferCount: 7, imageUrl: 'https://images.example/item.jpg' });
    expect(product.missingFields).toEqual([]);
    expect(product.sources.priceRon).toContain('dom');
  });

  it('不会选择推荐区的价格、销售方和图片', () => {
    const product = parseMarkup(`<section class="recommendations"><h1 class="page-title">推荐品</h1>
      <p class="product-new-price">1 Lei</p><a class="seller-name">eMAG</a>
      <div class="product-pictures-gallery"><img src="https://images.example/wrong.jpg"></div></section>
      <h1 class="page-title">当前商品</h1><p class="product-new-price">199<sup>99</sup> Lei</p>`);
    expect(product.title).toBe('当前商品');
    expect(product.priceRon).toBe(199.99);
    expect(product.sellerName).toBeNull();
    expect(product.imageUrl).toBeNull();
  });

  it('只使用与当前 URL 匹配的 JSON-LD，数字价额有效', () => {
    const product = parseMarkup(structured({ '@graph': [
      { '@type': 'Product', url: 'https://www.emag.ro/vechi/pd/OLD123/', name: '旧商品', offers: { '@type': 'Offer', price: 1 } },
      { '@type': 'Product', url: currentUrl, name: '匹配商品', image: ['https://images.example/right.jpg'],
        offers: { '@type': 'Offer', price: 250.5, priceCurrency: 'RON', seller: { name: 'eMAG' } } },
    ] }));
    expect(product).toMatchObject({ title: '匹配商品', priceRon: 250.5, sellerName: 'eMAG', isEmagSeller: true });
    expect(product.sources.priceRon).toContain('jsonld');
  });

  it('当前 DOM 优先于陈旧结构化价格', () => {
    const product = parseMarkup(`<h1 class="page-title">现价</h1><div class="product-new-price">500<sup>99</sup> Lei</div>` +
      structured({ '@type': 'Product', url: currentUrl, name: '结构化标题', offers: { '@type': 'Offer', price: 50 } }));
    expect(product.title).toBe('现价');
    expect(product.priceRon).toBe(500.99);
  });

  it('忽略未确定商品身份、聚合最低价以及非 RON 结构化报价', () => {
    for (const data of [
      { '@type': 'Product', name: '身份未知', offers: { '@type': 'Offer', price: 1 } },
      { '@type': 'Product', url: currentUrl, offers: { '@type': 'AggregateOffer', lowPrice: 1, highPrice: 9 } },
      { '@type': 'Product', url: currentUrl, offers: { '@type': 'Offer', price: 1, priceCurrency: 'USD' } },
    ]) expect(parseMarkup(structured(data)).priceRon).toBeNull();
  });

  it('销售方严格识别官方名称，配送方不是销售方', () => {
    expect(parseMarkup('<div class="product-seller">Vândut de <a>eMAG Marketplace</a> și livrat de <a>eMAG</a></div>').isEmagSeller).toBe(false);
    expect(parseMarkup('<div class="product-seller">Livrat de <a>eMAG</a></div>').sellerName).toBeNull();
    expect(parseMarkup('<div class="product-seller">Vândut de <a> eMAG </a></div>').isEmagSeller).toBe(true);
  });

  it('兼容销售配送合并文案、无变音符号及冒号', () => {
    expect(parseMarkup('<div class="product-seller">Vândut și livrat de: <a>eMAG</a></div>').sellerName).toBe('eMAG');
    expect(parseMarkup('<div class="product-seller">Vandut de: <a>Partener</a> si livrat de: <a>eMAG</a></div>').sellerName).toBe('Partener');
  });

  it('从匈牙利站购买框的商家链接读取销售方及其主报价', () => {
    const document = new DOMParser().parseFromString(`
      <div class="product-page-pricing product-highlight">
        <p class="product-new-price">9.676 Ft</p>
        <div>Forgalmazza a(z): <span><a href="/qipunike/123/v?ref=see_vendor_page">Qipunike</a><span>3.9 ★</span></span></div>
        <div>Kiszállítja: <a href="/emag/1/v?ref=see_vendor_page">eMAG</a> raktáron</div>
      </div>`, 'text/html');
    const product = parseProduct(document, hungarianUrl);
    expect(product).toMatchObject({ productId: 'DZ7Y8N3BM', sellerName: 'Qipunike', isEmagSeller: false,
      newOfferSellers: [{ name: 'Qipunike', sellerType: 'primary', price: { amount: 9676, currency: 'HUF' } }] });
    expect(product.missingFields).not.toContain('sellerName');
  });

  it('识别匈牙利站销售方纯文本并排除评分和配送说明', () => {
    const document = new DOMParser().parseFromString(
      '<div class="product-seller">Forgalmazza a(z): Qipunike 3.9 ★ Kiszállítja: eMAG</div>', 'text/html');
    expect(parseProduct(document, hungarianUrl).sellerName).toBe('Qipunike');
  });

  it('忽略匈牙利站复用卖家标记的配送方及推荐区商家链接', () => {
    const document = new DOMParser().parseFromString(`
      <div class="product-buy-box">
        <div class="recommendations">Forgalmazza a(z): <a href="/other/123/v?ref=see_vendor_page">Other</a></div>
        <div>Kiszállítja: <a class="seller-name" href="/emag/1/v?ref=see_vendor_page">eMAG</a></div>
      </div>`, 'text/html');
    expect(parseProduct(document, hungarianUrl).sellerName).toBeNull();
  });

  it('从销售方组织的语义名称提取名称', () => {
    expect(parseMarkup('<div itemprop="seller" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="eMAG"><span itemprop="address">București</span></div>').sellerName).toBe('eMAG');
  });

  it('缺失报价数为 null，明确没有其他报价为 0', () => {
    expect(parseMarkup('<h1 class="page-title">商品</h1>').otherOfferCount).toBeNull();
    expect(parseMarkup('<div id="other-offers">Nu există alte oferte</div>').otherOfferCount).toBe(0);
    expect(parseMarkup('<a href="#other-offers">Alte oferte (12 oferte)</a>').otherOfferCount).toBe(12);
    expect(parseMarkup('<a href="#other-offers">Alte oferte (12)</a>').otherOfferCount).toBe(12);
  });

  it('拒绝脚本图片并在损坏 JSON-LD 时完整报告缺失字段', () => {
    const product = parseMarkup('<script type="application/ld+json">{broken</script><div class="product-pictures-gallery"><img src="javascript:alert(1)"></div>');
    expect(product.imageUrl).toBeNull();
    expect(product.missingFields).toEqual(['title', 'imageUrl', 'priceRon', 'sellerName', 'otherOfferCount']);
    expect(product.sources).toEqual({});
  });

  it('忽略配送方节点上复用的卖家类名', () => {
    expect(parseMarkup('<div class="product-seller">Livrat de <a class="seller-name">eMAG</a></div>').sellerName).toBeNull();
  });

  it('忽略属于其他商品语义容器的价格', () => {
    const product = parseMarkup(`<section itemscope itemtype="https://schema.org/Product">
      <a itemprop="url" href="https://www.emag.ro/alt/pd/OTHER123/">其他商品</a>
      <meta itemprop="price" content="1"></section>`);
    expect(product.priceRon).toBeNull();
  });

  it('不把语义聚合报价中的最低价格当作当前售价', () => {
    const product = parseMarkup('<div itemscope itemtype="https://schema.org/AggregateOffer"><meta itemprop="price" content="1"></div>');
    expect(product.priceRon).toBeNull();
  });

  it('读取明确当前商品的语义属性及安全相对图片', () => {
    const product = parseMarkup(`<article itemscope itemtype="https://schema.org/Product">
      <meta itemprop="url" content="${currentUrl}"><h1 itemprop="name">语义商品</h1>
      <meta itemprop="price" content="999.50"><meta itemprop="image" content="/images/item.jpg">
      <span itemprop="seller">eMAG</span></article>`);
    expect(product).toMatchObject({ title: '语义商品', priceRon: 999.5, imageUrl: 'https://www.emag.ro/images/item.jpg', sellerName: 'eMAG' });
  });

  it('多个结构化报价只采用明确匹配当前商品的唯一报价', () => {
    const offers = [
      { '@type': 'Offer', url: 'https://www.emag.ro/alt/pd/OTHER123/', price: 1 },
      { '@type': 'Offer', url: currentUrl, price: 999 },
    ];
    expect(parseMarkup(structured({ '@type': 'Product', url: currentUrl, offers })).priceRon).toBe(999);
    expect(parseMarkup(structured({ '@type': 'Product', url: currentUrl, offers: [{ price: 1 }, { price: 2 }] })).priceRon).toBeNull();
  });

  it('已声明错误商品URL时不允许同名SKU覆盖身份判断', () => {
    expect(parseMarkup(structured({ '@type': 'Product', url: 'https://evil.test/item', sku: 'ABC123', offers: { price: 1 } })).priceRon).toBeNull();
  });

  it('图片懒加载属性不安全时继续尝试安全的src', () => {
    expect(parseMarkup('<div class="product-pictures-gallery"><img data-src="data:text/plain,wrong" src="https://images.example/fallback.jpg"></div>').imageUrl).toBe('https://images.example/fallback.jpg');
  });

  it('其他报价区域的价格和卖家不能充当购买框信息', () => {
    const markup = '<div id="other-offers"><p class="product-new-price">10 Lei</p><span class="seller-name">其他商户</span></div>';
    expect(parseMarkup(markup + '<p class="product-new-price">500 Lei</p><span class="seller-name">当前商户</span>')).toMatchObject({ priceRon: 500, sellerName: '当前商户' });
    expect(parseMarkup(markup).priceRon).toBeNull();
  });

  it('通用容器中的配送方语义标记不能被误判成销售方', () => {
    expect(parseMarkup('<div>Livrat de <span itemprop="seller">eMAG</span></div>').sellerName).toBeNull();
  });

  it('独立配送说明不应抹掉明确的销售方语义', () => {
    expect(parseMarkup('<article><span itemprop="seller">eMAG</span><p>Livrat de Fan Courier</p></article>').sellerName).toBe('eMAG');
    expect(parseMarkup('<article><span itemprop="seller" itemscope><meta itemprop="name" content="eMAG"></span><p>Livrat de Fan Courier</p></article>').sellerName).toBe('eMAG');
  });

  it('不读取隐藏节点中的旧售价', () => {
    expect(parseMarkup('<p class="product-new-price" hidden>50 Lei</p><p class="product-new-price">500 Lei</p>').priceRon).toBe(500);
  });

  it('不同价额的结构化报价不能补齐当前购买框的销售方', () => {
    const product = parseMarkup('<p class="product-new-price">500 Lei</p>' + structured({ '@type': 'Product', url: currentUrl,
      offers: { '@type': 'Offer', price: 50, seller: { name: 'eMAG' } } }));
    expect(product.priceRon).toBe(500);
    expect(product.sellerName).toBeNull();
  });
});
