import { afterEach, describe, expect, it, vi } from 'vitest';
import { match1688Material, materialOptions } from '../src/utils/gpsrMaterials';
import { readCurrentProduct } from '../src/utils/productImport';

afterEach(() => {
  vi.unstubAllGlobals();
  document.title = '';
  document.body.replaceChildren();
});

describe('GPSR 当前商品导入', () => {
  it('只在支持的商品站点通过活动标签页读取标题', async () => {
    const executeScript = vi.fn(async () => [{ result: { title: '  Wireless Earbuds  ', attributes: [] } }]);
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn(async () => [{ id: 24, url: 'https://detail.1688.com/offer/123.html' }]) },
      scripting: { executeScript },
    });

    await expect(readCurrentProduct(null)).resolves.toEqual({
      source: { text: 'Wireless Earbuds', language: '' }, fields: { material: '', model: '', productSize: '' },
    });
    expect(executeScript).toHaveBeenCalledTimes(1);
  });

  it('导入 1688 商品标题和属性表里的材质，跳过区块外的信息', async () => {
    const productTitle = '适用苹果17promax手机壳新款iPhone17磨砂14plus保护套13轻薄散热';
    document.title = `${productTitle} - 阿里巴巴`;
    document.body.innerHTML = `<h1>深圳市亿云帆科技有限公司</h1><div>${productTitle}</div>
      <table><tr><th>材质</th><td>皮革</td></tr></table>
      <h2>商品属性</h2>
      <div><div><span>材质</span><strong>腈纶</strong></div></div>
      <table><tr><td>货号</td><td>CASE-17</td><td>材质</td><td>塑料（ＡＢＳ）</td></tr>
        <tr><td>尺寸规格</td><td>130*180,130*220,100*150</td></tr></table>
      <h2>包装信息</h2><table><tr><td>重量(g)</td><td>800</td></tr></table>`;
    vi.stubGlobal('chrome', {
      tabs: { query: async () => [{ id: 24, url: 'https://detail.1688.com/offer/1061795557510.html?sourceId=test' }] },
      scripting: { executeScript: async ({ func }: { func: () => unknown }) => [{ result: func() }] },
    });

    await expect(readCurrentProduct(null)).resolves.toEqual({
      source: { text: productTitle, language: 'zh-CN' },
      fields: { material: 'abs', model: 'CASE-17', productSize: '130*180,130*220,100*150' },
    });
    document.querySelector('h2')?.remove();
    document.querySelector('div > div')?.remove();
    document.querySelector('table:nth-of-type(2)')?.remove();
    document.body.insertAdjacentHTML('beforeend', '<section><h3>规格参数</h3><dl><dt>主要原料</dt><dd>硅胶</dd></dl></section>');
    await expect(readCurrentProduct(null)).resolves.toMatchObject({ fields: { material: 'silicone' } });
  });

  it('1688 商品页只有站点标题时报告没有可导入的标题', async () => {
    document.title = '阿里巴巴';
    document.body.innerHTML = '<h1>深圳市亿云帆科技有限公司</h1>';
    vi.stubGlobal('chrome', {
      tabs: { query: async () => [{ id: 24, url: 'https://detail.1688.com/offer/123.html' }] },
      scripting: { executeScript: async ({ func }: { func: () => unknown }) => [{ result: func() }] },
    });

    await expect(readCurrentProduct(null)).rejects.toThrow('当前商品页面没有可导入的标题。');
  });

  it('对不支持的站点不执行页面脚本', async () => {
    const executeScript = vi.fn();
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn(async () => [{ id: 24, url: 'https://example.com/product' }]) },
      scripting: { executeScript },
    });

    await expect(readCurrentProduct(null)).rejects.toThrow('请在 eMAG 或 1688 商品页');
    expect(executeScript).not.toHaveBeenCalled();
  });
});

describe('1688 材质映射', () => {
  it.each([
    ['腈纶', 'acrylic'], ['纯棉', 'cotton'], ['棉', 'cotton'], ['Cotton', 'cotton'], ['涤纶', 'polyester'],
    ['聚酯纤维', 'polyester'], ['羊毛', 'wool'], ['混纺', 'blended'], ['塑料', 'plastic'],
    ['食品级 ＰＰ', 'pp'], ['ABS塑料', 'abs'], ['PVC', 'pvc'], ['硅胶', 'silicone'], ['304不锈钢', 'stainlessSteel'],
    ['铝合金', 'aluminumAlloy'], ['铁', 'iron'], ['实木', 'wood'], ['木质', 'wood'], ['竹制', 'bamboo'],
    ['玻璃', 'glass'], ['陶瓷', 'ceramic'], ['皮革', 'leather'], ['PU皮革', 'polyurethane'],
    ['未知', ''], ['application', ''], ['support', ''],
  ])('将 %s 对应到材质 %s', (input, expected) => {
    expect(match1688Material([['面料', input]])).toBe(expected);
  });

  it('识别字段、比例和三语译文，仅在缺少具体材质时采用通用材质', () => {
    expect(match1688Material([['颜色', '铁'], ['材质：', '织物'], ['主面料成分', '100% 棉']])).toBe('cotton');
    expect(match1688Material([['主面料成分', '95% 棉、5% 氨纶']])).toBe('blended');
    expect(match1688Material([['材质', 'ABS+不锈钢']])).toBe('');
    expect(match1688Material([['品牌', '塑料']])).toBe('');
    expect(materialOptions.find(({ id }) => id === 'plastic')).toMatchObject({
      label: '塑料', en: 'Plastic', ro: 'Plastic', bg: 'Пластмаса', hu: 'Műanyag',
    });
  });
});
