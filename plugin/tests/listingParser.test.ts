import { describe, expect, it, vi } from 'vitest';
import manifest from '../manifest.json';
import { listingMarketFromUrl } from '../src/content/listing/listingRoute';
import { cardSelector, parseListing } from '../src/content/listing/parseListing';
import { calculateListingKpis, filterAndSortListing } from '../src/content/listing/listingData';
import { hasListingBrandFilterMutation, isListingBrandFilterNode, matchListingBrandCandidates } from '../src/content/listing/listingBrands';
import emagCardSamples from './fixtures/emag-card-samples.html?raw';

const pageUrl = 'https://www.emag.ro/search/casti';
const parse = (html: string, url = pageUrl) => parseListing(new DOMParser().parseFromString(html, 'text/html'), url);

describe('列表页识别', () => {
  it.each([
    ['https://www.emag.ro/search/casti/p2', 'RO'],
    ['https://emag.bg/search?query=test', 'BG'],
    ['https://www.emag.hu/elektronika/fulhallgatok/c?ref=menu', 'HU'],
    ['https://www.emag.ro/laptopuri/c/filter/sort-price', 'RO'],
    ['https://www.emag.ro/casti/pd/ABC12/', null],
    ['https://www.emag.ro/searchbar', null],
    ['https://www.emag.ro/oferta/campanie', null],
    ['https://example.org/search/casti', null],
  ])('识别 %s', (url, market) => {
    expect(listingMarketFromUrl(url)).toBe(market);
  });

  it('三站含 www 和不带 www 的列表页使用专用内容脚本', () => {
    const entry = manifest.content_scripts.find(({ js }) => js.includes('src/content/listing/index.tsx'));
    expect(entry?.matches).toEqual(expect.arrayContaining(['ro', 'bg', 'hu'].flatMap((country) =>
      ['', 'www.'].flatMap((subdomain) => ['/search*', '/*/c*'].map((path) => 'https://' + subdomain + 'emag.' + country + path)))));
    expect(manifest.content_security_policy.extension_pages).toBe("script-src 'self'; object-src 'self'");
    expect(manifest.host_permissions).toEqual(['https://air.1688.com/*', 'https://detail.1688.com/*']);
  });
});

describe('列表卡片解析', () => {
  it('按 Unicode 词边界识别完整品牌名，忽略包含关系并以筛选数量解决多品牌冲突', () => {
    const brands = new Map([
      ['constantin coffee', { name: 'Constantin Coffee', count: 2 }],
      ['coffee', { name: 'Coffee', count: 900 }],
      ['kahve dunyasi', { name: 'Kahve Dünyası', count: 4 }],
      ['jacobs', { name: 'Jacobs', count: 120 }],
      ['tassimo', { name: 'Tassimo', count: 80 }],
      ['davidoff', { name: 'Davidoff', count: 90 }],
      ['lor', { name: "L'or", count: 65 }],
      ['nespresso', { name: 'Nespresso', count: 300 }],
      ['oem', { name: 'OEM', count: 1000 }],
    ]);
    expect(matchListingBrandCandidates('Cafea Constantin Coffee 500g', brands)).toBe('Constantin Coffee');
    expect(matchListingBrandCandidates('Cafea Kahve Dunyasi', brands)).toBe('Kahve Dünyası');
    expect(matchListingBrandCandidates('Cafea capsule Jacobs Tassimo', brands)).toBe('Jacobs');
    expect(matchListingBrandCandidates('Capsule cafea L’OR Espresso Splendente, compatibile cu sistemul Nespresso', brands)).toBe("L'or");
    expect(matchListingBrandCandidates('Cafea capsule Davidoff Crema Intense Lungo, compatibile Nespresso', brands)).toBe('Davidoff');
    expect(matchListingBrandCandidates('Capsule compatibile cu sistemul Nespresso', brands)).toBeNull();
    expect(matchListingBrandCandidates('CoffeeCompatible accessory', brands)).toBeNull();
  });

  it('解析用户实测卡片中的 Genius 图标、广告占位、品牌筛选和商品内嵌数据', () => {
    const products = parse(emagCardSamples, 'https://www.emag.ro/search/espressor?ref=effective_search');
    expect(products).toHaveLength(3);
    expect(products.map(({ id }) => id)).toEqual(['DQ4F2J3BM', 'D082H02BM', 'DZBL1HMBM']);
    expect(products.map(({ isGenius }) => isGenius)).toEqual([true, true, true]);
    expect(products.map(({ isPromoted }) => isPromoted)).toEqual([true, false, true]);
    expect(products.map(({ brand }) => brand)).toEqual(['DeLonghi', 'DeLonghi', 'DeLonghi']);
    expect(products[0]).toMatchObject({ price: { amount: 1692.96, currency: 'RON' }, seller: null, isEmagSeller: null });
    expect(calculateListingKpis(products)).toMatchObject({ geniusShare: 1, promoted: 2, topBrand: { name: 'DeLonghi', count: 3, share: 1 } });
    expect(filterAndSortListing(products, { keyword: '', excludePromoted: true, lowReviewsOnly: false, geniusOnly: false }, null))
      .toEqual([products[1]]);
  });

  it('从罗马尼亚实测卡片结构识别 Genius，并忽略空白活动占位', () => {
    const promoted = '<div class="card-v2-badge-cmp-holder d-flex align-items-start flex-column">' +
      '<div class="js-vcr-card-badge-placeholder vcr-card-badge-placeholder visible"></div><div class="js-vcr-badge-placeholder"></div></div>';
    const products = parse(
      '<div class="card-item card-standard js-product-data js-card-clickable" data-product-id="100797981" data-offer-vcr-price="1692.96" data-name="Espressor automat De’Longhi Magnifica">' +
      '<div class="card-v2-badges"><div class="card-v2-badge badge-genius"><i class="em em-genius-text"></i></div></div>' +
      promoted + '</div>' +
      '<div class="card-item" data-name="Genius 在商品标题里"><div class="card-v2-badges" hidden><div class="card-v2-badge badge-genius"></div></div></div>',
    );
    expect(products.map(({ isPromoted, isGenius }) => [isPromoted, isGenius])).toEqual([[false, true], [false, false]]);
    expect(calculateListingKpis(products)).toMatchObject({ promoted: 0, geniusShare: 0.5 });
  });

  it('通过可见伪元素文案识别 Promovat，不将券和活动占位误判为广告', () => {
    const originalBody = document.body.innerHTML;
    document.body.innerHTML =
      '<div class="card-item" data-name="活动商品"><div class="card-v2-badge-cmp-holder"><span class="cmp-badge-xmas-deals">XMAS Deals</span>' +
      '<div class="js-vcr-card-badge-placeholder visible"></div><span class="persnl-badge">Voucher -15% Extra</span></div></div>' +
      '<div class="card-item" data-name="广告商品"><div class="card-v2-badge-cmp-holder">' +
      '<div class="js-vcr-card-badge-placeholder visible" data-promo-label="true"></div></div></div>';
    const getComputedStyle = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => ({
      content: pseudo === '::before' && element.matches('[data-promo-label]') ? '"Promovat ⓘ"' : 'none',
    }) as CSSStyleDeclaration);
    try {
      expect(parseListing(document, pageUrl).map(({ isPromoted }) => isPromoted)).toEqual([false, true]);
    } finally {
      getComputedStyle.mockRestore();
      document.body.innerHTML = originalBody;
    }
  });

  it('优先使用卡片明确字段，再用内嵌数据或当前品牌筛选项补齐', () => {
    const products = parse(
      '<aside><div><h3><span>Brand</span></h3><label><input type="checkbox">DeLonghi (195)</label>' +
      '<label><input type="checkbox">Philips (141)</label></div>' +
      '<div><h3>Tip</h3><label>Espressor (22)</label></div></aside>' +
      '<div id="card_grid"><div class="card-item" data-name="Espressor De’Longhi cu accesorii Philips" data-offer-id="123">' +
      '<button data-product=\'{"pnk":"TEST1","currency":"RON","price":1692.96}\'></button></div>' +
      '<div class="card-item" data-name="Espressor Philips" data-brand="Direct Brand" data-vendor="eMAG"></div>' +
      '<div class="card-item" data-name="Espressor" data-seller="12345" data-product=\'{"brand":{"name":"JSON Brand"},"vendor":{"name":"Partner"}}\'></div>' +
      '<div class="card-item" data-name="Espressor PhilipsCompatible" data-product="not JSON"></div></div>',
    );
    expect(products).toMatchObject([
      { id: 'TEST1', brand: 'DeLonghi', seller: null, isEmagSeller: null },
      { brand: 'Direct Brand', seller: 'eMAG', isEmagSeller: true },
      { brand: 'JSON Brand', seller: 'Partner', isEmagSeller: false },
      { brand: null, seller: null, isEmagSeller: null },
    ]);
  });

  it('从当前 Brand 筛选项补齐 Biovita 与 Heinner，并统一品牌撇号和大小写', () => {
    const products = parse(
      '<aside><section class="brand-filter"><h3>Brand</h3><label><input type="checkbox">Biovita (12)</label>' +
      '<label><input type="checkbox">Heinner (8)</label><label><input type="checkbox">DeLonghi (4)</label>' +
      '</section></aside><div class="card-item" data-name="Aparat Biovita pentru bucătărie"></div>' +
      '<div class="card-item" data-name="Cuptor HEINNER 45L"></div>' +
      '<div class="card-item" data-name="Espressor De’Longhi"></div>' +
      '<div class="card-item" data-name="HeinnerCompatible accessory"></div>',
    );
    expect(products.map(({ brand }) => brand)).toEqual(['Biovita', 'Heinner', 'DeLonghi', null]);
  });

  it('识别异步更新的品牌筛选栏变更以便重读品牌词典', () => {
    const document = new DOMParser().parseFromString(
      '<aside><div class="brand-filter"><h3><span>Brand</span></h3><label><input type="checkbox">Biovita (12)</label></div></aside>' +
      '<div class="card-item" data-name="Heinner"></div>',
      'text/html',
    );
    const brandLabel = document.querySelector('.brand-filter label')!;
    const productCard = document.querySelector('.card-item')!;
    expect(isListingBrandFilterNode(document, brandLabel.firstChild!, cardSelector)).toBe(true);
    expect(isListingBrandFilterNode(document, productCard, cardSelector)).toBe(false);
  });

  it('一批页面变化只扫描一次结构化品牌标题', () => {
    const document = new DOMParser().parseFromString(
      '<aside><div><h3>Brand</h3><label><input type="checkbox">Biovita (12)</label></div></aside>' +
      '<div class="content"><span>页面变化</span><p>其他变化</p></div>',
      'text/html',
    );
    const changedNodes = [document.querySelector('label')!, document.querySelector('.content p')!];
    const querySelectorAll = vi.spyOn(document, 'querySelectorAll');

    expect(hasListingBrandFilterMutation(document, changedNodes, cardSelector)).toBe(true);
    expect(querySelectorAll).toHaveBeenCalledTimes(1);
  });

  it('提取罗马尼亚语商品、上标价格、原价、评分、评论和可见徽标', () => {
    const products = parse(
      '<div id="card_grid"><div class="card-item" data-brand-name="Test Brand" data-original-price="2.000,00">' +
      '<span class="badge">Promovat ⓘ</span><img alt="Genius" src="https://images.example.org/genius-logo.png">' +
      '<a class="card-v2-thumb" href="/casti/pd/AB12/"><img data-src="//images.example.org/main.jpg?a=1&amp;b=2" src="data:image/png;base64,x"></a>' +
      '<a class="card-v2-title" href="/casti/pd/AB12/">Căști  fără fir</a>' +
      '<div class="installment"><span class="product-new-price">200,00 Lei</span></div>' +
      '<p class="product-new-price">1.234<sup>,56</sup> Lei</p>' +
      '<span class="star-rating-text"><strong>4.32</strong> (305)</span>' +
      '<span class="product-seller">Vândut și livrat de eMAG</span></div></div>',
    );
    expect(products).toEqual([{
      id: 'AB12', url: 'https://www.emag.ro/casti/pd/AB12/', imageUrl: 'https://images.example.org/main.jpg?a=1&b=2',
      title: 'Căști fără fir', brand: 'Test Brand', price: { amount: 1234.56, currency: 'RON' },
      originalPrice: { amount: 2000, currency: 'RON' }, discount: 38.3, rating: 4.32, reviewCount: 305,
      isPromoted: true, isGenius: true, seller: 'eMAG', isEmagSeller: true,
    }]);
  });

  it('从星级无障碍标签读取评分，同时从括号文本读取评论数', () => {
    const [product] = parse(
      '<div class="card-item" data-product-id="THINKVISION" data-name="ThinkVision E27Q-40">' +
      '<div class="star-rating" role="img" aria-label="5 din 5 stele"></div>' +
      '<span class="rating-text"><span>(3)</span></span></div>',
    );

    expect(product).toMatchObject({ rating: 5, reviewCount: 3 });
  });

  it('识别保加利亚站 EUR、历史 BGN、原价标签和已确认的零评论', () => {
    const products = parse(
      '<div data-product-card data-product-id="123" data-product-name="Слушалки" data-price="1.199,50" data-review-count="0" data-emag-seller="false"></div>' +
      '<div class="card-item" data-product-id="456"><p class="product-old-price"><s>199,00 лв.</s><span class="badge">-25%</span></p>' +
      '<p class="product-new-price">149,25 лв.</p><span class="label">Реклама</span></div>',
      'https://emag.bg/slushalki/c',
    );
    expect(products[0]).toMatchObject({ id: '123', title: 'Слушалки', price: { amount: 1199.5, currency: 'EUR' },
      reviewCount: 0, isEmagSeller: false, seller: null });
    expect(products[1]).toMatchObject({ price: { amount: 149.25, currency: 'BGN' },
      originalPrice: { amount: 199, currency: 'BGN' }, discount: 25, isPromoted: true });
  });

  it('识别 HUF、匈牙利语评价和第三方卖家，未识别字段保留空值', () => {
    const [product] = parse(
      '<div class="card-item" data-pnk="HU111" data-title="Kávéfőző"><p class="product-new-price">15 490 Ft</p>' +
      '<span itemprop="ratingValue" content="4,80"></span><span class="review-count">1 207 értékelés</span>' +
      '<span data-seller-name="Másik Bolt"></span><span hidden class="badge">Genius</span></div>',
      'https://www.emag.hu/search/kavefozo',
    );
    expect(product).toMatchObject({ id: 'HU111', url: null, imageUrl: null, brand: null, title: 'Kávéfőző',
      price: { amount: 15490, currency: 'HUF' }, originalPrice: null, discount: null, rating: 4.8, reviewCount: 1207,
      seller: 'Másik Bolt', isEmagSeller: false, isGenius: false });
  });

  it('排除隐藏、骨架、推荐和重复卡片，保留同款的广告展示', () => {
    const html = '<div class="card-item rec-card-item" data-title="推荐"></div>' +
      '<div hidden><div class="card-item" data-title="隐藏"></div></div>' +
      '<div class="card-item skeleton" data-title="占位"></div><div class="card-item"></div>' +
      '<div class="card-item" data-product-id="AB12" data-title="同款"></div>' +
      '<div class="card-item" data-product-id="AB12" data-title="同款" data-price="100" data-promoted="false"></div>' +
      '<div class="card-item" data-product-id="AB12" data-title="同款" data-price="100" data-promoted></div>';
    expect(parse(html).map(({ id, isPromoted, price }) => [id, isPromoted, price?.amount]))
      .toEqual([['AB12', false, 100], ['AB12', true, 100]]);
    expect(parse(html, 'https://www.emag.ro/casti/pd/AB12/')).toEqual([]);
  });

  it('忽略不安全的链接和图片，拒绝将配送方、无效评分或缺失评论当作已知数据', () => {
    const [item] = parse('<div class="card-item" data-product-id="TEST" data-product-url="javascript:alert(1)" data-rating="7">' +
      '<a class="card-v2-title" href="https://example.org/x/pd/TEST/">Title</a>' +
      '<img src="data:image/png;base64,a"><span class="seller-info">Livrat de eMAG</span></div>');
    expect(item).toMatchObject({ url: null, imageUrl: null, rating: null, reviewCount: null, seller: null, isEmagSeller: null });
  });
});
