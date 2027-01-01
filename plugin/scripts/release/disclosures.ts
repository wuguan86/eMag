import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import { collectThirdPartyNotices } from './notices.ts';

type PublicEnvironment = Record<string, string | undefined>;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function renderThirdPartyNoticesPage(notices: string) {
  const sections = notices.trim().split(/\n(?=={10,} )/);
  const [, description] = sections[0].split('\n').map((line) => line.trim());
  const packageCards = sections.slice(1).map((section) => {
    const [heading, ...bodyLines] = section.split('\n');
    const name = heading.match(/^=+\s*(.+?)\s*=+$/)?.[1] ?? '许可条款';
    const body = bodyLines.join('\n').trim();
    const fileBlocks = [...body.matchAll(/(?:^|\n)--- (.+?) ---\n/g)];
    const summary = fileBlocks.length ? body.slice(0, fileBlocks[0].index).trim() : '';
    const licenses = fileBlocks.length
      ? fileBlocks.map((file, index) => {
        const textStart = file.index! + file[0].length;
        const textEnd = fileBlocks[index + 1]?.index ?? body.length;
        return '<section class="license-copy"><h3>' + escapeHtml(file[1]) + '</h3><pre>'
          + escapeHtml(body.slice(textStart, textEnd).trim()) + '</pre></section>';
      }).join('\n')
      : '<pre>' + escapeHtml(body) + '</pre>';
    const isAssetSources = name.includes('资产来源');
    return '<article class="notice-card"><header><h2>' + escapeHtml(name) + '</h2>'
      + (isAssetSources ? '' : '<p>生产依赖许可与版权</p>') + '</header>'
      + (summary ? '<p class="license-summary">' + escapeHtml(summary) + '</p>' : '')
      + (isAssetSources ? licenses : '<details class="license-details"><summary>点击展开完整许可文本（'
        + fileBlocks.length + ' 项）</summary><div class="license-content">' + licenses + '</div></details>')
      + '</article>';
  });

  return [
    '<!doctype html>', '<html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>第三方许可与资产来源 · eMAG 卖家工具箱</title>',
    '<style>body{margin:0;background:#f4f6fa;color:#23324a;font:15px/1.75 system-ui,"Microsoft YaHei",sans-serif}.page-header{background:#fff;border-bottom:1px solid #e5e9f1}.header-inner,main{max-width:920px;margin:auto;padding:22px 30px}.eyebrow{margin:0;color:#526683;font-size:12px;font-weight:700;letter-spacing:.08em}.page-title{display:flex;align-items:center;justify-content:space-between;gap:16px}.page-title h1{margin:5px 0;font-size:25px}.page-actions{display:flex;flex-wrap:wrap;gap:8px}.page-actions a{padding:8px 12px;border:1px solid #d6deea;border-radius:7px;color:#294c84;text-decoration:none;font-size:13px;font-weight:600}.page-actions a:first-child{background:#2157c5;border-color:#2157c5;color:white}.intro{margin:0;color:#637089}.notice-card{margin:18px 0;padding:22px 26px;background:#fff;border:1px solid #e0e6ef;border-radius:11px;box-shadow:0 2px 7px #24334a0b}.notice-card>header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:1px solid #edf0f4}.notice-card h2{margin:0;font-size:18px;overflow-wrap:anywhere}.notice-card>header p{margin:0;color:#748097;font-size:12px}.license-summary{margin:13px 0;color:#53627a;font-size:13px}.license-details{margin-top:12px;border:1px solid #e4e9f1;border-radius:7px;background:#fafbfd}.license-details summary{padding:10px 13px;color:#294c84;font-size:13px;font-weight:600;cursor:pointer}.license-content{padding:0 13px 13px}.license-copy{margin-top:12px}.license-copy h3{margin:0 0 7px;color:#475976;font-size:12px;text-transform:uppercase;letter-spacing:.05em}.license-copy pre,.notice-card>pre{margin:0;padding:16px 18px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f8fa;border:1px solid #edf0f4;border-radius:7px;color:#38465b;font:12px/1.65 ui-monospace,Consolas,monospace}.page-footer{padding:12px 0 32px;color:#7a8598;font-size:12px}.page-footer a{color:#2157c5}@media(max-width:600px){.header-inner,main{padding:16px}.page-title{align-items:flex-start;flex-direction:column}.notice-card{padding:17px}.notice-card>header{align-items:flex-start;flex-direction:column}}</style>',
    '</head><body><header class="page-header"><div class="header-inner">',
    '<p class="eyebrow">eMAG SELLER TOOLKIT · OPEN SOURCE NOTICES</p>',
    '<div class="page-title"><h1>第三方许可与资产来源</h1><nav class="page-actions" aria-label="页面操作">',
    '<a href="THIRD_PARTY_NOTICES.txt" download>下载原始许可文本</a>',
    '<a href="privacy.html">返回隐私说明</a></nav></div></div></header>',
    '<main><p class="intro">' + escapeHtml(description) + '</p>',
    ...packageCards,
    '<footer class="page-footer">本站同时提供完整许可文本供保存和核对。</footer></main></body></html>',
  ].join('\n');
}

export function normalizePublicPolicyUrl(value: string | undefined) {
  if (!value?.trim()) return '';
  let url: URL;
  try { url = new URL(value.trim()); }
  catch { throw new Error('公开隐私政策地址必须是有效的 HTTPS 地址。'); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('公开隐私政策必须使用 HTTPS，地址不能包含账号或密码。');
  }
  if (url.hostname === 'localhost' || url.hostname.endsWith('.localhost') || url.hostname === '[::1]'
    || /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(url.hostname)) {
    throw new Error('公开隐私政策不能使用本机或局域网地址。');
  }
  return url.href;
}

export function renderPrivacyPage(environment: PublicEnvironment) {
  const policyUrl = normalizePublicPolicyUrl(environment.VITE_PRIVACY_POLICY_URL);
  const email = environment.VITE_SUPPORT_EMAIL?.trim() || '591004761@qq.com';
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error('公开联系邮箱格式无效。');
  const publisher = environment.VITE_PUBLISHER_NAME?.trim() || '四川润林寰宇贸易有限责任公司';
  return [
    '<!doctype html>', '<html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>隐私与数据说明 · eMAG 卖家工具箱</title>',
    '<style>body{margin:0;background:#f5f7fb;color:#25324a;font:15px/1.8 system-ui,sans-serif}main{max-width:760px;margin:32px auto;padding:32px;background:#fff;border:1px solid #dce4f0;border-radius:12px}h1{font-size:26px;line-height:1.4}h2{font-size:18px;margin-top:28px}a{color:#1d4ed8;overflow-wrap:anywhere}.policy-link{display:inline-block;margin:8px 0 20px;padding:10px 14px;border-radius:6px;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600}.notice{padding:14px;background:#f0f5fb;border-left:4px solid #2f67d8}@media(max-width:600px){main{margin:0;padding:22px;border:0;border-radius:0}}</style>',
    '</head><body><main><h1>隐私与数据说明</h1>',
    '<p>本页是扩展内的数据处理摘要。完整政策和最新更新时间以运营方公开页面为准。</p>',
    policyUrl ? '<p><a class="policy-link" href="' + escapeHtml(policyUrl) + '" target="_blank" rel="noopener noreferrer">查看完整隐私政策</a></p>' : '',
    '<h2>本机保存</h2>',
    '<p>企业资料、模板、表单、采购成本和试算参数保存在当前浏览器。账号会话令牌保存在可信扩展上下文可访问的浏览器会话存储，关闭浏览器后清除。你可以在扩展内清理资料，或卸载扩展并清除其本地数据。</p>',
    '<h2>主动使用的联网功能</h2>',
    '<p>你主动使用账号与会员功能时，扩展后台会向账号服务提交手机号、密码或短信验证码。登录令牌仅保存在扩展会话存储中，网页脚本无法读取。短信由阿里云短信服务（Dysmsapi）发送，完整处理范围见运营方公开政策。</p>',
    '<p>使用品名提炼或翻译时，扩展会发送本次处理的品名及已知的原文语言至品名服务，由合作模型生成结果。企业资料、采购成本和店铺账号信息不会随请求上传。</p>',
    '<p>使用 1688 图片搜索时，扩展会将当前商品图片提交给 1688 搜索服务，不会发送至品名服务。</p>',
    '<h2>网页读取与联系</h2>',
    '<p>扩展在支持的 eMAG 页面读取商品信息，并在你主动导入 1688 商品时读取标题和属性。自有品名服务日志记录操作类型、状态和耗时，不记录商品名称，按 30 个自然日配置清理。</p>',
    '<p>eMAG 卖家工具箱由独立第三方提供。数据处理问题请联系 ' + escapeHtml(email) + '。</p>',
    '<div class="notice">公开政策地址未配置时，本页仍提供基本摘要。发布正式扩展前应配置并验证公开政策链接。</div>',
    '<h2>运营与联系</h2>',
    '<p>运营主体为 ' + escapeHtml(publisher) + '。</p>',
    '<p>联系邮箱为 <a href="mailto:' + escapeHtml(email) + '">' + escapeHtml(email) + '</a>。</p>',
    '</main></body></html>',
  ].join('\n');
}

export function releaseDisclosures(environment: PublicEnvironment, root: string): Plugin {
  const privacyPage = renderPrivacyPage(environment);
  return {
    name: 'release-disclosures',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const route = request.url?.split('?')[0];
        if (route === '/privacy.html') {
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          response.end(privacyPage);
          return;
        }
        if (route !== '/THIRD_PARTY_NOTICES.html' && route !== '/THIRD_PARTY_NOTICES.txt') return next();
        try {
          const notices = await collectThirdPartyNotices(root);
          response.setHeader('Content-Type', route.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
          response.end(route.endsWith('.html') ? renderThirdPartyNoticesPage(notices) : notices);
        } catch (error) {
          console.error('生成第三方许可页面失败。', error);
          response.statusCode = 500;
          response.end('第三方许可页面暂时无法生成。');
        }
      });
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'privacy.html', source: privacyPage });
      const notices = await collectThirdPartyNotices(root);
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.html', source: renderThirdPartyNoticesPage(notices) });
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.txt', source: notices });
      for (const name of ['Noto-OFL.txt', 'Droid-NOTICE.txt']) {
        this.emitFile({ type: 'asset', fileName: 'licenses/' + name,
          source: await readFile(path.join(root, 'src/assets/fonts', name), 'utf8') });
      }
    },
  };
}
