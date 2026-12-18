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
});
