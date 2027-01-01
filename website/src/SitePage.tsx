import { App } from './App';
import { AccountPage } from './AccountPage';
import { PrivacyPage } from './PrivacyPage';
import { ToolPage } from './ToolPage';
import { resolveInstallLink } from './installLink';
import type { PublicPage } from './publicPages';
import { siteConfig } from './siteConfig';

const installUrl = resolveInstallLink(siteConfig.chromeStoreUrl)
  ?? 'https://chromewebstore.google.com/detail/fmmgoccclamilkekkclfbfkladoejdgm';

export function SitePage({ page }: { page: PublicPage }) {
  switch (page.id) {
    case 'home': return <App/>;
    case 'privacy': return <PrivacyPage/>;
    case 'account': return <AccountPage/>;
    case 'terms': return <TermsPage/>;
    default: return <ToolPage type={page.id} installUrl={installUrl}/>;
  }
}

function TermsPage() {
  return <main className="section-wrap privacy-document"><a href="/">返回首页</a><h1>用户协议</h1>
    <p>更新日期：2027 年 1 月 1 日</p>
    <h2>服务范围</h2><p>本产品提供 eMAG 商品辅助、1688 图片搜索、利润试算和资料整理工具。基础工具无需登录。账号仅用于身份验证、会员权益及设备会话管理。</p>
    <h2>账号与安全</h2><p>请使用本人可接收短信的手机号注册并妥善保管密码。你可在用户中心撤销设备或删除账号。重置密码会撤销该账号的全部登录设备。</p>
    <h2>数据与删除</h2><p>删除账号会移除手机号和密码、撤销全部会话。为维护安全审计完整性，账号标识记录会去标识化保留，会员权益和交易记录按适用法律及财务处理要求另行保留或处理。</p>
    <h2>工具结果</h2><p>利润及合规资料为辅助信息，需结合实际合同、产品和适用法规自行核对。</p>
    <p><a href="/privacy.html">隐私政策</a></p></main>;
}
