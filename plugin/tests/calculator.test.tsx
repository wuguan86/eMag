import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProfitCalculator } from '../src/components/ProfitCalculator';
import { ProductFollowSelling } from '../src/components/ProductFollowSelling';
import { Toolkit } from '../src/components/Toolkit';
import type { ProductSnapshot } from '../src/types';
import { parseProduct } from '../src/utils/productParser';
import { parseVoucherLabel } from '../src/utils/voucher';

const product: ProductSnapshot = { productId: 'FORMTEST', url: 'https://www.emag.ro/test/pd/FORMTEST/', title: '测试商品', imageUrl: null, priceRon: 129.99, sellerName: '商户', isEmagSeller: false, otherOfferCount: null, brandName: null, breadcrumbs: null, lowestOtherOfferRon: null, sources: {}, missingFields: ['imageUrl', 'otherOfferCount'], capturedAt: 0 };
afterEach(cleanup);

function commitNumber(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('利润面板提交与校验', () => {
  it('无商品上下文时可手动填写售价和采购成本并计算利润', () => {
    const { container } = render(<ProfitCalculator product={null}/>);
    commitNumber('销售价', '100');
    commitNumber('采购成本', '30');
    expect(container.querySelector('.profit-result.pending')).toBeNull();
    expect(container.querySelector('.profit-result.high, .profit-result.low, .profit-result.loss')).not.toBeNull();
  });

  it('每次销售价变化都按四档重新计算 Genius 费用', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'GENIUSPRICE' }}/>);
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('8');
    commitNumber('Genius 费用', '2');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('2');

    commitNumber('销售价', '45');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('4');
    commitNumber('销售价', '35');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('3');
    commitNumber('销售价', '60');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('5');
    commitNumber('销售价', '30');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('3');
    commitNumber('销售价', '399.99');
    expect((screen.getByLabelText('Genius 费用') as HTMLInputElement).value).toBe('8');
  });

  it('采购成本只在失焦时提交，无效成本不能通过切换运费绕过', () => {
    const { container } = render(<ProfitCalculator product={product}/>);
    const procurement = screen.getByLabelText('采购成本');
    fireEvent.focus(procurement); fireEvent.change(procurement, { target: { value: '30' } });
    expect(container.querySelector('.profit-result.pending')).not.toBeNull();
    fireEvent.blur(procurement);
    expect(container.querySelector('.profit-result.high')).not.toBeNull();
    fireEvent.focus(procurement); fireEvent.change(procurement, { target: { value: '-5' } }); fireEvent.blur(procurement);
    expect(container.querySelector('.profit-result.pending')).not.toBeNull();
    fireEvent.change(screen.getByLabelText('头程计费'), { target: { value: 'weight' } });
    fireEvent.change(screen.getByLabelText('头程计费'), { target: { value: 'fixed' } });
    expect(container.querySelector('.profit-result.pending')).not.toBeNull();
  });

  it('切站点更新VAT，手调后普通重渲染不覆盖并保留FBE配送费', () => {
    const view = render(<ProfitCalculator product={{ ...product, productId: 'SITETEST' }}/>);
    fireEvent.change(screen.getByLabelText('VAT 参考站点'), { target: { value: 'HU' } });
    expect((screen.getByLabelText('VAT 税率') as HTMLInputElement).value).toBe('27');
    expect(screen.getByLabelText('销售价').parentElement?.textContent).toContain('RON');
    const vat = screen.getByLabelText('VAT 税率');
    fireEvent.focus(vat); fireEvent.change(vat, { target: { value: '5' } }); fireEvent.blur(vat);
    view.rerender(<ProfitCalculator product={{ ...product, productId: 'SITETEST', title: '更新标题' }}/>);
    expect((screen.getByLabelText('VAT 税率') as HTMLInputElement).value).toBe('5');
    expect((screen.getByLabelText('FBE 履约费') as HTMLInputElement).value).toBe('15');
  });

  it('按类目匹配佣金，手调不受异步类目变化影响，支持恢复自动', () => {
    const current = { ...product, productId: 'COMMISSIONTEST', categoryLeafId: 1407, breadcrumbs: ['Fashion', 'Ghete barbati'] };
    const view = render(<ProfitCalculator product={current}/>);
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('18');
    expect(screen.getByText(/已匹配参考佣金 18%（可按合同修改）/)).toBeTruthy();
    const commission = screen.getByLabelText('平台佣金率');
    fireEvent.focus(commission); fireEvent.change(commission, { target: { value: '13' } }); fireEvent.blur(commission);
    view.rerender(<ProfitCalculator product={{ ...current, breadcrumbs: ['Telefoane mobile'] }}/>);
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('13');
    fireEvent.click(screen.getByRole('button', { name: '恢复类目匹配' }));
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('18');
  });

  it('没有 ID 或匹配类目时保留默认佣金并提示可按合同调整', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'UNKNOWNCOMMISSION', breadcrumbs: ['Unknown'] }}/>);
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('16');
    expect(screen.getByText(/未匹配罗马尼亚站类目，16% 仅作试算默认值/)).toBeTruthy();
  });

  it('展示品牌与自营风险，并通过最低报价回调提供试算售价', () => {
    const onApplyPrice = vi.fn();
    render(<ProductFollowSelling product={{ ...product, productId: 'RISKTEST', sellerName: 'eMaG', isEmagSeller: true, brandName: 'Columbia', lowestOtherOfferRon: 99.9 }} onApplyPrice={onApplyPrice}/>);
    expect(screen.getByText('eMAG 自营（跟卖高风险）')).toBeTruthy();
    expect(screen.getByText('品牌商品（Columbia），跟卖需品牌授权')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '用此价试算' }));
    expect(onApplyPrice).toHaveBeenCalledWith(99.9);
  });

  it('从商品跟卖入口选择最低报价后自动切到利润计算并填入售价', () => {
    render(<Toolkit product={{ ...product, lowestOtherOfferRon: 99.9 }}/>);
    fireEvent.click(screen.getByRole('button', { name: '用此价试算' }));
    expect(screen.getByRole('button', { name: '利润计算' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('99.9');
  });

  it('商品面板同时展示 Genius 状态、近期评论和 Resigilate 独立报价', () => {
    const { rerender } = render(<ProductFollowSelling onApplyPrice={() => undefined} product={{
      ...product, productId: 'SIGNALTEST', isGenius: true,
      reviewActivity: { latestDate: '2026-10-28', recentCount: 3, incomplete: true },
      refurbishedOffer: { available: true, startingPrice: { amount: 97, currency: 'RON' } },
      newOfferSellers: [{ name: 'Magazin Nou', price: { amount: 1499.99, currency: 'RON' }, delivery: 'FBE' }],
      lowestNewOffer: { amount: 1499.99, currency: 'RON' },
    }}/>);
    expect(screen.getByText('Genius', { exact: true })).toBeTruthy();
    expect(screen.getByText('2026-10-28')).toBeTruthy();
    expect(screen.getByText('近 30 天可见新增 3 条')).toBeTruthy();
    expect(screen.getByText('当前页面未加载完整评论列表')).toBeTruthy();
    expect(screen.getByText('有报价 · 起售价 97.00 RON')).toBeTruthy();
    expect(screen.getByText('开箱/翻新 (Resigilate)')).toBeTruthy();
    expect(screen.getAllByText('1499.99 RON')).toHaveLength(2);
    fireEvent.click(screen.getByText('查看卖家报价'));
    expect(screen.getByText('Magazin Nou')).toBeTruthy();
    expect(screen.getByText('FBE')).toBeTruthy();
    rerender(<ProductFollowSelling onApplyPrice={() => undefined} product={{ ...product, productId: 'NOGENIUS', isGenius: false }}/>);
    expect(screen.getByText('非 Genius')).toBeTruthy();
  });

  it.each([
    ['缺少报价信息', undefined],
    ['明确无报价', { available: false, startingPrice: null }],
    ['报价缺少价格', { available: true, startingPrice: null }],
  ])('Resigilate %s 时隐藏整行', (_description, refurbishedOffer) => {
    render(<ProductFollowSelling product={{ ...product, refurbishedOffer }} onApplyPrice={() => undefined}/>);
    expect(screen.queryByText('开箱/翻新 (Resigilate)')).toBeNull();
    expect(screen.queryByText(/暂无翻新报价/)).toBeNull();
  });

  it('区分第三方跟卖数与仅主卖家，并显示评价与折叠报价提示', () => {
    const { rerender } = render(<ProductFollowSelling onApplyPrice={() => undefined} product={{
      ...product, productId: 'SELLERCOUNT', sellerName: 'eMAG', isEmagSeller: true,
      otherOfferCount: 0, offersCollapsed: true,
      productRating: { score: 4.32, reviewCount: 305, recommendationPercent: 81 },
    }}/>);
    expect(screen.getByText('4.32★ · 305 条评论 · 81% 推荐')).toBeTruthy();
    expect(screen.getByText('0 家跟卖')).toBeTruthy();
    expect(screen.getByText('仅主卖家在售')).toBeTruthy();
    expect(screen.queryByText(/需点开网页获取完整明细/)).toBeNull();
    rerender(<ProductFollowSelling onApplyPrice={() => undefined} product={{
      ...product, productId: 'COLLAPSEDTHIRDPARTY', sellerName: 'eMAG', isEmagSeller: true,
      otherOfferCount: 1, offersCollapsed: true,
      newOfferSellers: [{ name: 'eMAG', price: { amount: 1692.96, currency: 'RON' }, delivery: null, sellerType: 'primary' }],
    }}/>);
    expect(screen.getByText('1 家跟卖')).toBeTruthy();
    expect(screen.getByText('含主卖家共 2 家')).toBeTruthy();
    expect(screen.getByText('需点开网页获取完整明细（1 家报价尚未加载）')).toBeTruthy();
    rerender(<ProductFollowSelling onApplyPrice={() => undefined} product={{
      ...product, productId: 'LOADEDTHIRDPARTY', sellerName: 'eMAG', isEmagSeller: true,
      otherOfferCount: 1, offersCollapsed: true, offerDrawerLoaded: true,
      newOfferSellers: [
        { name: 'eMAG', price: { amount: 1692.96, currency: 'RON' }, delivery: null, sellerType: 'primary' },
        { name: 'RIVI GROUP', price: { amount: 1748.99, currency: 'RON' }, delivery: 'Easybox', sellerType: 'third-party' },
      ],
    }}/>);
    expect(screen.queryByText(/需点开网页获取完整明细/)).toBeNull();
    rerender(<ProductFollowSelling onApplyPrice={() => undefined} product={{ ...product, productId: 'THIRDPARTY', sellerName: 'eMAG', otherOfferCount: 2 }}/>);
    expect(screen.getByText('2 家跟卖')).toBeTruthy();
    expect(screen.getByText('含主卖家共 3 家')).toBeTruthy();
  });

  it('Alta oferta 重复卡片折叠为 eMAG 一家，同时恢复最低价试算和卖家明细', () => {
    const document = new DOMParser().parseFromString(`
      <h1 class="page-title">DeLonghi</h1>
      <div class="product-highlight"><p class="product-new-price">1.692<sup>,96</sup> Lei</p>
        <div class="product-seller">Vândut de <a>eMAG</a> 4.8★</div>
      </div>
      <section id="other-offers"><h2>Alta oferta</h2>
        <article class="price-sort-card"><span class="offer-seller">eMAG 4.8★</span><p class="product-new-price">1.692<sup>,96</sup> Lei</p></article>
        <article class="delivery-sort-card"><span class="offer-seller"> eMAG <span>4.8★</span></span><p class="product-new-price">1.692<sup>,96</sup> Lei</p></article>
      </section>
      <a href="#other-offers">Vezi toate ofertele</a>
      <script>EM.url = {"path":"/test/pd/UIOFFER/"};
        EM.pnk="UIOFFER";
        EM.has_multiple_offers=true;
        EM.offers_count=2;
        EM.multiple_offers_count=1;</script>`,
    'text/html');
    const snapshot = parseProduct(document, 'https://www.emag.ro/test/pd/UIOFFER/');
    const onApplyPrice = vi.fn();
    const { container } = render(<ProductFollowSelling product={snapshot} onApplyPrice={onApplyPrice}/>);
    expect(screen.getByText('1 家跟卖')).toBeTruthy();
    expect(screen.getByText('需点开网页获取完整明细（1 家报价尚未加载）')).toBeTruthy();
    fireEvent.click(screen.getByText('查看卖家报价'));
    const details = screen.getByText('查看卖家报价').closest('details')!;
    expect(details.querySelector('li strong')?.textContent).toBe('eMAG（主卖家）');
    expect(details.querySelector('li span')?.textContent).toBe('1692.96 RON');
    expect(details.querySelectorAll('li')).toHaveLength(1);
    expect(container.querySelector('.offer-price-value')?.textContent).toBe('1692.96 RON');
    fireEvent.click(screen.getByRole('button', { name: '用此价试算' }));
    expect(onApplyPrice).toHaveBeenCalledWith(1692.96);
  });

  it.each([['bg', 'BG', '20', 'EUR'], ['hu', 'HU', '27', 'HUF']] as const)('在 .%s 使用对应 VAT 默认值和站点本币', (domain, market, rate, currency) => {
    render(<ProfitCalculator product={{ ...product, productId: market, url: `https://www.emag.${domain}/test/pd/${market}/`, priceRon: null, categoryLeafId: 1407 }}/>);
    expect((screen.getByLabelText('VAT 参考站点') as HTMLSelectElement).value).toBe(market);
    expect((screen.getByLabelText('VAT 税率') as HTMLInputElement).value).toBe(rate);
    expect(screen.getByLabelText('销售价').parentElement?.textContent).toContain(currency);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('16');
  });

  it('保加利亚商品明确标注历史 BGN 时保留该币种', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'HISTORICALBGN', url: 'https://www.emag.bg/test/pd/HISTORICALBGN/',
      priceRon: null, pagePrice: { amount: 149.25, currency: 'BGN' } }}/>);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('149.25');
    expect(screen.getByLabelText('销售价').parentElement?.textContent).toContain('BGN');
  });

  it('异步加载 Voucher 时保留手填价，点击才应用且不会重复折扣', () => {
    const current = { ...product, productId: 'VOUCHERTEST', priceRon: 200 };
    const view = render(<ProfitCalculator product={current}/>);
    commitNumber('销售价', '165');
    view.rerender(<ProfitCalculator product={{
      ...current, voucher: { label: 'Voucher -15% Extra', discount: { kind: 'percent', amount: 15 } },
    }}/>);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('165');
    const apply = screen.getByRole('button', { name: '按券后价试算' });
    fireEvent.click(apply);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('170');
    fireEvent.click(apply);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('170');
  });

  it.each([
    ['1.439,02 Lei cu voucher', '存在促销券', '页面券后价'],
    ['Voucher -15% Extra', '促销券 -15%', '预估券后价'],
  ])('点击 %s 的快捷试算填入 1439.02 RON', (label, summary, priceLabel) => {
    render(<ProfitCalculator product={{ ...product, priceRon: 1692.96, voucher: parseVoucherLabel(label) }}/>);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('1692.96');
    expect(screen.getByText(summary)).toBeTruthy();
    expect(screen.getByText(`${priceLabel} 1439.02 RON`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '按券后价试算' }));
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('1439.02');
  });

  it('促销提示只显示中文摘要和券后价，滤掉活动原文和按钮文案', () => {
    const document = new DOMParser().parseFromString(
      '<h1>测试商品</h1><p class="product-new-price">1.692,96 Lei</p>' +
      '<div class="vcr-voucher-placeholder"><strong>Voucher -15% Extra</strong>' +
      '<span>1.439<sup>,02</sup> Lei cu voucher</span><p>XMAS Deals Cumpara de peste 100 Lei din campanie</p>' +
      '<button>Salveaza voucher</button><a href="#save">Salvează voucherul</a></div>', 'text/html',
    );
    const { container } = render(<ProfitCalculator product={parseProduct(document, product.url)}/>);
    expect(container.querySelector('.voucher-promotion')?.textContent).toBe('促销券 -15% · 满 100 RON 可用?页面券后价 1439.02 RON按券后价试算');
    const original = screen.getByRole('img', { name: '促销券原文' }).getAttribute('title');
    expect(original).toContain('1.439,02 Lei cu voucher XMAS Deals Cumpara de peste 100 Lei din campanie');
    expect(original).not.toMatch(/Salveaz[ăa]/i);
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('1692.96');
    fireEvent.click(screen.getByRole('button', { name: '按券后价试算' }));
    expect((screen.getByLabelText('销售价') as HTMLInputElement).value).toBe('1439.02');
  });

  it('共用单件重量和尺寸判断 Easybox 与 FBE，切换头程模式或修改计费重不影响尾程', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'EASYBOXTEST' }}/>);
    const shippingMode = screen.getByLabelText('头程计费');
    fireEvent.change(shippingMode, { target: { value: 'weight' } });
    commitNumber('采购成本', '30');
    expect(screen.getByText('填入单件重量和三边尺寸后自动测算 FBE 履约费')).toBeTruthy();
    commitNumber('长', '10');
    commitNumber('宽', '47');
    commitNumber('高', '44');
    commitNumber('单件重量', '20');
    expect(screen.getByLabelText<HTMLInputElement>('计费总重').value).toBe('20');
    commitNumber('每公斤运费', '1');
    expect(screen.getByText(/可进 Easybox（小格）/)).toBeTruthy();
    const fbeHint = screen.getByText('FBE 参考 16.8 RON · PLC-6 / 20000 g 档').parentElement;
    expect(fbeHint?.textContent).toContain('档 · 取回');
    fireEvent.change(shippingMode, { target: { value: 'fixed' } });
    expect(screen.queryByLabelText('计费总重')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('单件重量').value).toBe('20');
    fireEvent.change(shippingMode, { target: { value: 'weight' } });
    expect((screen.getByLabelText('计费总重') as HTMLInputElement).value).toBe('20');
    commitNumber('计费总重', '20.01');
    expect(screen.getByText(/可进 Easybox（小格）/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('FBE 履约费').value).toBe('16.8');
    fireEvent.click(screen.getByRole('button', { name: '恢复自动' }));
    commitNumber('单件重量', '20.01');
    expect(screen.getByText(/超出 Easybox 最大规格或限重/)).toBeTruthy();
    expect(fbeHint?.textContent).toContain('FBE 参考 21.8 RON · PLC-6 / 30000 g 档');
    commitNumber('宽', '190');
    expect(fbeHint?.textContent).toBe('未匹配 PLC-1～9 档位，请手动填写 FBE 履约费');
    expect(screen.getByLabelText<HTMLInputElement>('FBE 履约费').value).toBe('');
    commitNumber('FBE 履约费', '35');
    expect(screen.getByLabelText<HTMLInputElement>('FBE 履约费').value).toBe('35');
    commitNumber('宽', '47');
    expect(screen.getByLabelText<HTMLInputElement>('FBE 履约费').value).toBe('21.8');
  });

  it('共用规格自动计算整批重量，手填运单重量可恢复自动，件数只影响头程', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'UNITFREIGHT' }}/>);
    fireEvent.change(screen.getByLabelText('头程计费'), { target: { value: 'weight' } });
    commitNumber('单件重量', '1');
    commitNumber('商品个数', '12');
    expect(screen.getByLabelText<HTMLInputElement>('计费总重').value).toBe('12');
    commitNumber('每公斤运费', '40');
    expect(screen.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('40.00 RMB');
    commitNumber('长', '10');
    commitNumber('宽', '10');
    commitNumber('高', '10');
    expect((screen.getByLabelText('FBE 履约费') as HTMLInputElement).value).toBe('5.4');
    commitNumber('计费总重', '15');
    commitNumber('商品个数', '10');
    expect(screen.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('60.00 RMB');
    expect(screen.getByLabelText<HTMLInputElement>('FBE 履约费').value).toBe('5.4');
    fireEvent.click(screen.getByRole('button', { name: '恢复自动' }));
    expect(screen.getByLabelText<HTMLInputElement>('计费总重').value).toBe('10');
  });

  it('三种头程模式均可输入商品个数，并按整批费用分摊到单件', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'VOLUMEFREIGHT' }}/>);
    const shipping = within(screen.getByRole('heading', { name: '模块 ① 头程费用' }).closest('details')!);
    const mode = screen.getByLabelText('头程计费');
    fireEvent.change(mode, { target: { value: 'fixed' } });
    commitNumber('采购成本', '30');
    expect(screen.getByLabelText('包干总运费')).toBeTruthy();
    commitNumber('商品个数', '1');
    expect((screen.getByLabelText('商品个数') as HTMLInputElement).value).toBe('1');
    commitNumber('包干总运费', '30');
    commitNumber('商品个数', '3');
    expect(shipping.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('10.00 RMB');
    fireEvent.change(mode, { target: { value: 'volume' } });
    expect(screen.getByLabelText('商品个数')).toBeTruthy();
    expect(screen.queryByLabelText('包干总运费')).toBeNull();
    expect(screen.queryByLabelText('计费总重')).toBeNull();
    expect(screen.getByLabelText('计费总体积')).toBeTruthy();
    expect(screen.getByLabelText('每立方米运费')).toBeTruthy();
    expect((screen.getByLabelText('商品个数') as HTMLInputElement).value).toBe('3');
    expect(screen.getByLabelText<HTMLInputElement>('计费总体积').value).toBe('');
    commitNumber('计费总体积', '0.03');
    commitNumber('每立方米运费', '1000');
    expect(shipping.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('10.00 RMB');
    commitNumber('长', '10');
    commitNumber('宽', '20');
    commitNumber('高', '30');
    expect(screen.getByLabelText<HTMLInputElement>('计费总体积').value).toBe('0.03');
    fireEvent.click(screen.getByRole('button', { name: '恢复自动' }));
    expect(screen.getByLabelText<HTMLInputElement>('计费总体积').value).toBe('0.018');
    commitNumber('商品个数', '5');
    expect(screen.getByLabelText<HTMLInputElement>('计费总体积').value).toBe('0.03');
    commitNumber('商品个数', '3');
    expect(shipping.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('6.00 RMB');
    expect(screen.getByText('头程运费 6.00 RMB')).toBeTruthy();
    fireEvent.change(mode, { target: { value: 'weight' } });
    expect(screen.getByLabelText('商品个数')).toBeTruthy();
    expect(screen.queryByLabelText('计费总体积')).toBeNull();
    commitNumber('计费总重', '12');
    commitNumber('每公斤运费', '3');
    expect(shipping.getByText('单件头程').parentElement?.querySelector('output')?.textContent).toBe('12.00 RMB');
    expect(screen.getByLabelText('商品个数')).toBeTruthy();
    fireEvent.change(mode, { target: { value: 'fixed' } });
    expect(screen.getByLabelText('包干总运费')).toBeTruthy();
    expect(screen.queryByLabelText('计费总重')).toBeNull();
    expect(screen.queryByLabelText('每立方米运费')).toBeNull();
  });

  it('费用明细包含头程并按模块顺序展示', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'BREAKDOWNORDER' }}/>);
    commitNumber('采购成本', '30');
    fireEvent.change(screen.getByLabelText('头程计费'), { target: { value: 'fixed' } });
    commitNumber('包干总运费', '10');
    commitNumber('商品个数', '1');
    const breakdown = document.querySelector<HTMLDetailsElement>('.formula')!;
    expect(breakdown.open).toBe(false);
    expect(breakdown.querySelector('summary')?.textContent).toBe('查看费用明细');
    fireEvent.click(breakdown.querySelector('summary')!);
    expect(breakdown.open).toBe(true);
    expect(breakdown.querySelector('summary')?.textContent).toBe('收起费用明细');
    const labels = Array.from(document.querySelectorAll('.profit-breakdown dt'), (item) => item.querySelector('dd') ? item.firstChild?.textContent : item.textContent);
    expect(labels.slice(0, 8)).toEqual([
      '收入',
      '含税售价',
      'VAT 税额',
      '不含税售价',
      '成本与支出',
      '商品采购成本',
      '单件头程',
      'FBE 履约费',
    ]);
    expect(labels[8]).toMatch(/^仓储费（30天 · (淡季|旺季)）$/);
    expect(labels.slice(9, 14)).toEqual([
      '平台佣金（16%）',
      '广告费（0%）',
      'Genius 费用',
      '结汇损耗（1.5%）',
      '退货损耗（5%）',
    ]);
    expect(labels[14]).toBe('预估净利润');
    expect(within(breakdown).getByText('单件头程').parentElement?.textContent).toContain('10.00 RMB');
    expect(within(breakdown).getByText('商品采购成本').parentElement?.textContent).toContain('30.00 RMB');
    expect(document.querySelector('.breakdown-profit')?.textContent).toContain('RMB（');
    expect(document.querySelector('.breakdown-profit')?.textContent).toMatch(/RMB（[\d.]+ RON）$/);
  });

  it('从 dataLayer 获取 Category Leaf ID 并匹配工作簿佣金', () => {
    const document = new DOMParser().parseFromString(`
      <h1 class="page-title">LCD display</h1>
      <p class="product-new-price">100 Lei</p>
      <script>window.dataLayer = window.dataLayer || []; window.dataLayer.push({"categoryLeafId":49});</script>
    `, 'text/html');
    const parsed = parseProduct(document, 'https://www.emag.ro/monitor/pd/ID49/');
    expect(parsed.categoryLeafId).toBe(49);
    render(<ProfitCalculator product={parsed}/>);
    expect((screen.getByLabelText('平台佣金率') as HTMLInputElement).value).toBe('10');
  });

  it.each([
    [9, '淡季（1–9 月）'],
    [10, '旺季（10–12 月）'],
  ])('未手动选择时，系统月份为 %i 月默认选中 %s', (month, expectedSeason) => {
    vi.setSystemTime(new Date(2026, month - 1, 1));
    try {
      render(<ProfitCalculator product={product}/>);
      const season = screen.getByLabelText<HTMLSelectElement>('仓储季节');
      expect(Array.from(season.options, (option) => option.text)).toEqual(['淡季（1–9 月）', '旺季（10–12 月）']);
      expect(season.selectedOptions[0]?.text).toBe(expectedSeason);
    } finally {
      vi.useRealTimers();
    }
  });

  it('在仓 15 天免仓储、45 天按季节费率自动估算且支持手动覆盖', () => {
    render(<ProfitCalculator product={{ ...product, productId: 'STORAGEAUTO' }}/>);
    commitNumber('长', '10');
    commitNumber('宽', '10');
    commitNumber('高', '10');
    fireEvent.change(screen.getByLabelText('仓储季节'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('预计在仓天数'), { target: { value: '15' } });
    fireEvent.blur(screen.getByLabelText('预计在仓天数'));
    expect((screen.getByLabelText('预计仓储费') as HTMLInputElement).value).toBe('0');
    commitNumber('预计在仓天数', '45');
    expect((screen.getByLabelText('预计仓储费') as HTMLInputElement).value).toBe('0.02');
    commitNumber('预计仓储费', '0.9');
    fireEvent.change(screen.getByLabelText('仓储季节'), { target: { value: '10' } });
    expect((screen.getByLabelText('预计仓储费') as HTMLInputElement).value).toBe('0.9');
    fireEvent.click(screen.getByRole('button', { name: '恢复自动估算' }));
    expect((screen.getByLabelText('预计仓储费') as HTMLInputElement).value).toBe('0.03');
  });

  it('利润计算仅显示 FBE 尾程费用', () => {
    const { container } = render(<ProfitCalculator product={{ ...product, productId: 'FBMTEST' }}/>);
    fireEvent.change(screen.getByLabelText('头程计费'), { target: { value: 'fixed' } });
    commitNumber('采购成本', '30');
    expect((screen.getByLabelText('退货损耗率') as HTMLInputElement).value).toBe('5');
    expect(screen.queryByLabelText('履约模式')).toBeNull();
    expect(screen.queryByLabelText('自发货 (FBM)')).toBeNull();
    expect(screen.queryByLabelText('当地运费')).toBeNull();
    expect(screen.getByLabelText('FBE 履约费')).toBeTruthy();
    expect(screen.getByRole('group', { name: /商品包装尺寸/ })).toBeTruthy();
    expect(screen.queryByText(/小额订单附加费/)).toBeNull();
    expect(screen.queryByLabelText('小额订单门槛')).toBeNull();
    expect(screen.getByLabelText('仓储季节')).toBeTruthy();
    expect(screen.getByLabelText('预计仓储费')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('仓储季节'), { target: { value: '1' } });
    expect((screen.getByLabelText('仓储季节') as HTMLSelectElement).value).toBe('1');
    expect(screen.getByRole('heading', { name: '模块 ③ 仓库管理' })).toBeTruthy();
    expect(container.querySelector('.profit-result .result-value')).toBeTruthy();
  });
});
