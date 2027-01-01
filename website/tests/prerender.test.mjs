import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { build } from 'vite';

const origin = 'https://emag.toutouapp.cn';
const contentByPath = [
  ['/', 'index.html', ['卖家工具箱', '利润公式与试算示例', '预计净利润 ¥', '常见问题']],
  ['/privacy.html', 'privacy.html', ['隐私政策', '账号与短信验证', '浏览器本机保存的信息']],
  ['/terms.html', 'terms.html', ['用户协议', '账号与安全', '数据与删除']],
  ['/account/', 'account/index.html', ['用户中心', '账号与安全', '手机号（默认 +86）']],
  ['/tools/profit-calculator/', 'tools/profit-calculator/index.html', ['eMAG 三站利润计算器', '利润公式与试算示例', '罗马尼亚站示例', '常见问题']],
  ['/tools/commission/', 'tools/commission/index.html', ['eMAG 类目佣金与费用试算说明', '平台佣金 =', '预计佣金为 16 RON', '搜索类目', 'Scannere', '常见问题']],
  ['/tools/fbe-calculator/', 'tools/fbe-calculator/index.html', ['eMAG FBE 履约费试算指南', '单件履约费 =', '24 RON', '常见问题']],
  ['/guides/gpsr/', 'guides/gpsr/index.html', ['GPSR 商品安全与标签准备指南', '追溯标签填写示例', '2026-12-A', '常见问题']],
  ['/tools/storage-calculator/', 'tools/storage-calculator/index.html', ['eMAG 仓储费用计算器', '仓储天数', '常见问题']],
  ['/tools/genius-calculator/', 'tools/genius-calculator/index.html', ['eMAG Genius 费用计算器', '单件 Genius 费用', '常见问题']],
  ['/tools/gpsr-label/', 'tools/gpsr-label/index.html', ['GPSR 标签生成器', '产品编号', '产品尺寸 · 选填', '欧盟责任人 · EU REP', '制造商 · Manufacturer', '导出 PDF', '导出 PNG', '常见问题']],
];

test('官网构建将各公开页面的正文、元数据和站点地图写入产物', async () => {
  const output = await mkdtemp(path.join(tmpdir(), 'emag-site-prerender-'));
  try {
    await build({ logLevel: 'silent', publicDir: false, build: { outDir: output } });
    const titles = new Set();
    const descriptions = new Set();
    for (const [route, file, expectedText] of contentByPath) {
      const html = await readFile(path.join(output, file), 'utf8');
      const body = html.match(/<div id="root">([\s\S]+)<\/div>\s*<\/body>/)?.[1];
      assert.ok(body, `${route} 缺少根节点正文`);
      assert.equal((body.match(/<h1(?:\s|>)/g) ?? []).length, 1, route);
      for (const phrase of expectedText) assert.ok(body.includes(phrase), `${route} 缺少「${phrase}」`);
      titles.add(html.match(/<title>([^<]+)<\/title>/)?.[1]);
      descriptions.add(html.match(/<meta name="description" content="([^"]+)"/)?.[1]);
      assert.deepEqual([...html.matchAll(/rel="canonical" href="([^"]+)"/g)].map((match) => match[1]), [origin + route]);
      if (route === '/account/') assert.match(html, /<meta name="robots" content="noindex,nofollow"\/>/);
    }
    assert.ok(!titles.has(undefined) && titles.size === contentByPath.length);
    assert.ok(!descriptions.has(undefined) && descriptions.size === contentByPath.length);
    const sitemap = await readFile(path.join(output, 'sitemap.xml'), 'utf8');
    assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]),
      contentByPath.filter(([route]) => route !== '/account/').map(([route]) => origin + route));
    const robots = await readFile(path.join(output, 'robots.txt'), 'utf8');
    assert.deepEqual(robots.match(/^Sitemap: .+$/gm), [`Sitemap: ${origin}/sitemap.xml`]);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
