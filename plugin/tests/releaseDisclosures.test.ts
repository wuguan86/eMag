import { describe, expect, it } from 'vitest';
import { renderPrivacyPage, renderThirdPartyNoticesPage, normalizePublicPolicyUrl } from '../scripts/release/disclosures';

describe('随包隐私说明', () => {
  it('提供扩展内摘要，并将完整政策作为公开入口', () => {
    const html = renderPrivacyPage({ VITE_PRIVACY_POLICY_URL: 'https://emag.toutouapp.cn/privacy.html' });
    expect(html).toContain('完整政策和最新更新时间以运营方公开页面为准');
    expect(html).toContain('https://emag.toutouapp.cn/privacy.html');
    expect([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1])).toEqual([
      '本机保存', '主动使用的联网功能', '网页读取与联系', '运营与联系',
    ]);
    expect(html).toContain('品名及已知的原文语言');
    expect(html).toContain('提交给 1688 搜索服务');
    expect(html).toContain('按 30 个自然日配置清理');
    expect(html).toContain('查看完整隐私政策');
    expect(html).toContain('阿里云短信服务（Dysmsapi）');
    expect(html).toContain('令牌仅保存在扩展会话存储');
  });

  it('不发布内部配置或开发提示', () => {
    const html = renderPrivacyPage({
      VITE_GPSR_API_ORIGIN: 'https://private-api.example.com',
      VITE_MODEL_PROVIDER: '内部模型名称测试值',
      VITE_DATA_RETENTION_NOTICE: '该策略需要在服务器重新部署后生效。',
    });
    expect(html).not.toMatch(/private-api\.example\.com|内部模型名称测试值|服务器重新部署|尚待|部署层日志|实际控制台配置|chrome\.storage|localStorage|JPEG|90 秒/);
  });

  it('缺省使用正式运营信息，未配置网址时省略公开政策链接', () => {
    const html = renderPrivacyPage({});
    expect(html).toContain('四川润林寰宇贸易有限责任公司');
    expect(html).toContain('mailto:591004761@qq.com');
    expect(html).not.toContain('查看运营方公开隐私政策');
  });

  it('动态运营信息进行 HTML 转义，并提供公开政策入口', () => {
    const html = renderPrivacyPage({
      VITE_PUBLISHER_NAME: '<script>测试</script>',
      VITE_SUPPORT_EMAIL: 'support@example.com',
      VITE_PRIVACY_POLICY_URL: 'https://policy.example.com/privacy?a=1&b=2',
    });
    expect(html).toContain('&lt;script&gt;测试&lt;/script&gt;');
    expect(html).toContain('mailto:support@example.com');
    expect(html).toContain('href="https://policy.example.com/privacy?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">查看完整隐私政策</a>');
    expect(html).not.toContain('<script>');
  });

  it.each(['javascript:alert(1)', 'http://example.com/privacy', 'https://user:password@example.com/privacy', 'https://localhost/privacy', 'https://127.0.0.1/privacy'])('拒绝不安全的公开政策地址 %s', (url) => {
    expect(() => normalizePublicPolicyUrl(url)).toThrow(/HTTPS|公开|账号/);
  });
});

describe('第三方许可阅读页面', () => {
  it('使用 UTF-8 页面结构显示完整许可文本并保留原文下载', () => {
    const html = renderThirdPartyNoticesPage([
      'eMAG 卖家工具箱第三方许可声明',
      '以下收录生产依赖的许可与版权文本。',
      '',
      '========== @example/dependency@2.0.1 ==========',
      '声明许可：MIT',
      '',
      '--- LICENSE.txt ---',
      'Copyright © Example 作者。该软件按许可条款提供。',
      '',
      '========== 字体及矢量资产来源 ==========',
      '## 字体',
      '',
      '| 文件 | 许可与用途 |',
      '| --- | --- |',
      '| 示例字体 | SIL OFL 1.1 |',
    ].join('\n'));

    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<h1>第三方许可与资产来源</h1>');
    expect(html).toContain('@example/dependency');
    expect(html).toContain('声明许可：MIT');
    expect(html).toContain('<details class="license-details">');
    expect(html).toContain('点击展开完整许可文本');
    expect(html).toContain('Copyright © Example 作者');
    expect(html).toContain('字体及矢量资产来源');
    expect(html).toContain('href="THIRD_PARTY_NOTICES.txt" download');
    expect(html).not.toContain('该软件按许可条款提供。<script>');
  });
});
