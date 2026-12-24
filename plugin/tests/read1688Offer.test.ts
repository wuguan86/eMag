import { beforeEach, describe, expect, it } from 'vitest';
import { read1688Offer } from '../src/utils/read1688Offer';

describe('1688 商品属性读取', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = '测试商品 - 阿里巴巴';
  });

  it('同时读取灰底上下卡片和白底四列属性表，并停止于包装信息', () => {
    document.body.innerHTML = `
      <main>
        <h2>商品属性</h2>
        <div class="unstable-card-class">
          <div><span>材质</span><strong>腈纶</strong></div>
          <div><span>品牌</span><strong>其他</strong></div>
        </div>
        <table>
          <tbody>
            <tr><th>货号</th><td>bxZfT6PP</td><th>克重</th><td>800g~999g</td></tr>
            <tr><th>尺寸规格</th><td>130*180,130*220,100*150</td><th>图案</th><td>几何图案</td></tr>
          </tbody>
        </table>
        <h2>包装信息</h2>
        <table><tr><th>重量(g)</th><td>800</td></tr></table>
      </main>`;

    const parsed = read1688Offer();
    expect(parsed.title).toBe('测试商品');
    expect(parsed.attributes).toEqual(expect.arrayContaining([
      ['材质', '腈纶'], ['品牌', '其他'], ['货号', 'bxZfT6PP'], ['克重', '800g~999g'],
      ['尺寸规格', '130*180,130*220,100*150'], ['图案', '几何图案'],
    ]));
    expect(parsed.attributes).toHaveLength(6);
  });

  it('从页面初始化 JSON 的 offerDetail 属性数组补充 DOM 未展示的属性', () => {
    document.body.innerHTML = `
      <h2>商品属性</h2><div>商品属性尚未渲染</div><h2>包装信息</h2>
      <script>window.__INIT_DATA__ = {"offerDetail":{"attributes":[{"attributeName":"主要原料","attributeValue":"棉"},{"attributeName":"型号","attributeValue":"MODEL-9"}]}};</script>`;

    expect(read1688Offer().attributes).toEqual([['主要原料', '棉'], ['型号', 'MODEL-9']]);
  });

  it('只读取 SKU 叶子项，不把 SKU 分组容器或无关页面脚本当作规格', () => {
    document.body.innerHTML = `
      <div id="skuSelection">
        <div class="sku-item"><div class="sku-item">蓝色</div><span>深蓝色</span></div>
      </div>
      <script>window.analytics = {"name":"颜色推荐","type":"sku"};</script>`;

    expect(read1688Offer().skus).toEqual(['蓝色']);
  });

  it('从无固定 SKU 类名的颜色与尺码规格组生成组合', () => {
    document.body.innerHTML = `
      <div id="skuSelection">
        <div class="feature-item"><div class="feature-item-label">颜色</div><div>
          <button class="sku-filter-button"><span class="label-name">球刀黑色</span></button>
          <button class="sku-filter-button"><span class="label-name">球刀蓝色</span></button>
        </div></div>
        <div class="feature-item"><div class="feature-item-label">尺码</div><div class="expand-view-list-wrapper"><div class="expand-view-list">
          <div class="expand-view-item v-flex">S【31-34】 ¥70 库存209双</div>
          <div class="expand-view-item v-flex">M【35-38】 ¥70 库存268双</div>
        </div></div></div>
      </div>
      <table><tr><td>冰刀长度</td><td>咨询客服</td></tr></table>`;

    expect(read1688Offer().skus).toEqual([
      '球刀黑色 / S【31-34】', '球刀黑色 / M【35-38】',
      '球刀蓝色 / S【31-34】', '球刀蓝色 / M【35-38】',
    ]);
  });
});
