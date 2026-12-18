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
    '<style>body{margin:0;background:#f5f7fb;color:#25324a;font:15px/1.8 system-ui,sans-serif}main{max-width:860px;margin:32px auto;padding:32px;background:#fff;border:1px solid #dce4f0;border-radius:12px}h1{font-size:26px;line-height:1.4}h2{font-size:18px;margin-top:28px}a{color:#1d4ed8;overflow-wrap:anywhere}code{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:left;border:1px solid #dce4f0;vertical-align:top}.notice{padding:14px;background:#fff8e5;border-left:4px solid #d69b20}@media(max-width:600px){main{margin:0;padding:22px;border:0;border-radius:0}table{font-size:13px}td,th{padding:7px}}</style>',
    '</head><body><main><h1>隐私与数据说明</h1>',
    '<p>适用产品为 eMAG 卖家工具箱。说明更新日期为 2026 年 12 月 3 日。</p>',
    '<p>本扩展是独立第三方卖家辅助工具，用于商品信息读取、利润试算、1688 图搜和 GPSR 标签制作。eMAG、1688 的商标归各自权利人所有。</p>',
    '<h2>一、运营与联系</h2>',
    '<p>运营主体为 ' + escapeHtml(publisher) + '。</p>',
    '<p>联系邮箱为 <a href="mailto:' + escapeHtml(email) + '">' + escapeHtml(email) + '</a>。</p>',
    policyUrl ? '<p><a href="' + escapeHtml(policyUrl) + '" target="_blank" rel="noopener noreferrer">查看运营方公开隐私政策</a></p>'
      : '',
    '<h2>二、本机保存的数据</h2>',
    '<p>企业名称、地址、邮箱、联系人资料、企业模板、商品表单、采购成本及试算参数仅保存在你当前浏览器的本地存储中，不会上传至我们的服务器。PDF 在你的设备上生成，导出文件由你自行保存。</p>',
    '<p>你可以在扩展内清空表单中的商品信息、删除已保存的企业模板，或卸载扩展以移除其在浏览器中保存的全部本地数据。</p>',
    '<h2>三、品名提炼与翻译</h2>',
    '<p>点击“从当前商品导入”时，扩展会读取当前商品标题并自动提炼短品名。在 1688 详情页导入时，扩展也会读取该页商品属性并在本地匹配材质。点击“提炼品名”时，扩展使用表单中的原始品名。点击“翻译并生成三语品名”时，扩展优先使用短品名，未填写短品名时使用原始品名。</p>',
    '<p>扩展仅向我们的云端品名与翻译服务发送待处理的品名及原文语言（如已知）。服务会由合作的 AI 模型服务协助生成短品名或指定语种的译文，目标语种由服务预设。</p>',
    '<p>这些请求不会上传你的企业资料、采购成本或店铺账号信息。服务接收方会在建立网络连接时接触 IP 地址等通信所需的基础网络信息。</p>',
    '<h2>四、1688 图片搜索</h2>',
    '<p>你发起图搜后，扩展会在本机读取商品图片并提交给 1688，用于查找相似商品。图片的后续处理适用 1688 平台规则。</p>',
    '<p>图搜所需的临时数据仅在当前浏览器会话中使用，任务完成后清理，不会上传至我们的服务器。</p>',
    '<h2>五、权限用途</h2>',
    '<table><thead><tr><th>权限或站点</th><th>对应功能</th></tr></thead><tbody>',
    '<tr><td>storage</td><td>在浏览器中保存表单、企业模板和试算参数，并临时保存图搜所需的数据。</td></tr>',
    '<tr><td>activeTab / scripting</td><td>在你主动导入时读取当前受支持商品页的标题及 1688 商品属性。</td></tr>',
    '<tr><td>sidePanel</td><td>在浏览器侧边栏打开卖家工具。</td></tr>',
    '<tr><td>emag.ro、emag.bg、emag.hu 及其 www 入口</td><td>在 eMAG 商品页展示商品助手并读取商品信息。</td></tr>',
    '<tr><td>air.1688.com / detail.1688.com</td><td>分别用于执行你发起的 1688 图片搜索和读取你主动导入的商品标题及属性。</td></tr>',
    '<tr><td>云端品名与翻译服务站点</td><td>发送你主动发起的品名提炼和翻译请求。</td></tr>',
    '</tbody></table>',
    '<h2>六、服务日志与数据管理</h2>',
    '<p>运营方仅将品名和语言用于响应当次提炼或翻译请求，不将这些数据用于 AI 模型训练。自有品名服务的应用日志仅记录操作类型、状态和耗时，用于故障排查和安全防护。日志不包含企业表单或采购成本数据，按 30 个自然日自动清理。如需咨询数据删除或其他隐私问题，请通过第一节所列邮箱联系我们。</p>',
    '<h2>七、适用范围与使用核对</h2>',
    '<p>商品助手支持 eMAG 罗马尼亚、保加利亚和匈牙利商品页。利润试算统一使用 RON，保加利亚和匈牙利站的售价需换算后手动填写。利润试算与 GPSR 标签内容需要你核对实际费用、法规、标准、标志适用性及译文。</p>',
    '<p><a href="THIRD_PARTY_NOTICES.html">查看第三方许可与资产来源</a></p>',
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
