import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUpRight, Check, ChevronDown, Download, Menu, MessageCircle, ShieldCheck, X,
} from 'lucide-react';
import { resolveInstallLink } from './installLink';
import { privacyPolicyHref, siteConfig } from './siteConfig';
import { WechatContactDialog, wechatDialogId } from './WechatContactDialog';
import { Demo, Features } from './Showcase';
import { Calculator } from './Calculator';

const installUrl = resolveInstallLink(siteConfig.chromeStoreUrl)
  ?? 'https://chromewebstore.google.com/detail/fmmgoccclamilkekkclfbfkladoejdgm?utm_source=item-share-cb';

const offlinePackage = {
  href: '/assets/downloads/eMAG-seller-toolkit-1.1.2-20261225.zip',
  version: '1.1.2',
  updatedAt: '2026 年 12 月 25 日',
};

const offlineSteps = [
  '解压 ZIP，放到固定文件夹',
  <>在 Chrome 地址栏输入 <code>chrome://extensions</code></>,
  <>开启右上角的「开发者模式」</>,
  <>点击「加载已解压的扩展程序」，选择解压后的 extension 文件夹</>,
  '刷新 eMAG 商品页即可使用',
];

function OfflineInstallContent() {
  return <div className="offline-content">
    <p>优先通过 Chrome 应用商店安装，扩展可自动更新。离线包仅用于无法访问商店的网络环境，安装后不会自动更新。</p>
    <a className="offline-download" href={offlinePackage.href} download><Download size={15}/> 下载离线安装包</a>
    <p className="offline-version">版本：{offlinePackage.version} · 更新日期：{offlinePackage.updatedAt}</p>
      <p>更新离线版本时，在同一个 Chrome 配置中重新加载原 extension 文件夹，再刷新 eMAG 商品页。新浏览器配置中的本地数据需重新设置。</p>
    <ol>{offlineSteps.map((step, index) => <li key={index}><span>{index + 1}</span>{step}</li>)}</ol>
  </div>;
}

function OfflineInstallDialog({ dialogRef }: { dialogRef: React.RefObject<HTMLDialogElement | null> }) {
  return <dialog className="offline-dialog" ref={dialogRef} aria-labelledby="offline-title" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <button className="offline-close" type="button" aria-label="关闭安装说明" onClick={() => dialogRef.current?.close()}><X size={19}/></button>
    <p className="eyebrow"><span/> 离线安装</p><h2 id="offline-title">安装说明</h2><OfflineInstallContent/>
  </dialog>;
}

const navigation = [
  ['features', '产品功能'], ['calculator', '利润计算器'], ['tools', '在线工具'], ['workflow', '使用教程'], ['faq', '常见问题'],
];

function Brand({ onClick }: { onClick?: () => void }) {
  return <a className="brand" href="#top" onClick={onClick}><img width="38" height="38" src="/icon.png" alt=""/>eMAG 卖家工具箱</a>;
}

type ContactProps = { onContact: () => void };

function Header({ onContact }: ContactProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  useEffect(() => {
    const sections = navigation.map(([id]) => document.getElementById(id));
    const update = () => {
      const current = sections.find(section => {
        const bounds = section?.getBoundingClientRect();
        return bounds && bounds.top <= 150 && bounds.bottom > 150;
      });
      setActive(current?.id ?? '');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return <header className="site-header" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    <Brand onClick={() => setOpen(false)}/>
    <button className="menu-toggle" aria-label={open ? '关闭菜单' : '打开菜单'} aria-expanded={open}
      aria-controls="navigation" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
    <nav id="navigation" className={open ? 'open' : ''} onClick={() => setOpen(false)}>
      {navigation.map(([id, label]) => <a key={id} href={'#' + id}
        aria-current={active === id ? 'location' : undefined}>{label}</a>)}
      <button aria-haspopup="dialog" aria-controls={wechatDialogId} onClick={onContact}>联系我们</button>
    </nav>
    <a className="button button-primary" href={installUrl}>安装插件 <ArrowUpRight size={17}/></a>
  </header>;
}

const steps = [
  ['安装并固定插件', <>在桌面版 Chrome 打开<a className="link" href={installUrl}>应用商店</a>，添加扩展后，在工具栏的扩展程序菜单中固定工具箱。</>],
  ['打开 eMAG 页面', '在搜索页或类目页打开选品大表。进入商品详情页，点击工具箱图标打开侧栏。'],
  ['核对成本与标签', '用主图搜同款，填写采购和物流费用试算利润。切换到 GPSR 标签，核对资料后导出。'],
] as const;

function Guide() {
  return <section id="workflow" className="section-wrap guide">
    <p className="eyebrow">使用教程</p>
    <h2>三步开始使用卖家工具箱</h2>
    <ol>{steps.map(([title, text], index) => <li key={title}>
      <b>0{index + 1}</b><h3>{title}</h3><p>{text}</p>
    </li>)}</ol>
    <div className="privacy-band">
      <ShieldCheck size={34}/>
      <div><h3>企业资料和常用参数保存在本机</h3>
        <p>主动图搜时，主图会提交给 1688。提炼或翻译品名时，品名和已知原文语言会发送至服务端。</p>
      </div>
      <a className="link" href={privacyPolicyHref}>权限与隐私政策 <ArrowUpRight size={17}/></a>
    </div>
  </section>;
}

const questions = [
  ['支持哪些站点和浏览器？', '支持 eMAG 罗马尼亚（RO）、保加利亚（BG）和匈牙利（HU）三站。请使用桌面版 Google Chrome 120 或更高版本。'],
  ['怎么安装和打开插件？', <>从 <a className="link" href={installUrl}>Chrome 应用商店</a> 添加插件，打开 eMAG 商品页后点击扩展图标。<a className="link" href="#workflow">查看使用教程</a></>],
  ['无法访问 Chrome 应用商店怎么办？', <OfflineInstallContent/>],
  ['使用前需要注册账号吗？', '工具箱无需注册。企业模板、标签草稿和常用参数保存在当前浏览器中。'],
  ['1688 图搜会上传什么？', '仅在你主动发起搜索后，插件才会把当前商品主图提交给 1688 图片搜索服务。图片不会发送至工具箱的品名服务。'],
  ['利润试算和实际结算会有差异吗？', '会。请核对实际汇率、税率、合同佣金和履约费用。官网使用简化示例，插件中可进一步设置 Genius、广告、仓储和损耗等费用。'],
  ['GPSR 标签可以直接作为合规结论吗？', '不能。工具箱帮助整理资料和生成标签草稿。请根据产品、适用法规及销售市场核对内容。'],
] as const;

function FAQ({ onContact }: ContactProps) {
  return <section id="faq" className="section-wrap faq">
    <div><h2>常见问题</h2><p>还有疑问？联系微信客服或加入卖家交流群。</p>
      <button className="link" onClick={onContact}><MessageCircle size={19}/> 联系微信客服</button>
    </div>
    <div>{questions.map(([question, answer], index) =>
      <details name="questions" key={question} open={index === 0}>
        <summary>{question}<ChevronDown size={19}/></summary><div>{answer}</div>
      </details>)}
    </div>
  </section>;
}

function Footer() {
  return <footer className="site-footer">
    <div className="section-wrap">
      <details id="updates">
        <summary>版本更新记录 v{offlinePackage.version} · {offlinePackage.updatedAt}<ChevronDown size={18}/></summary>
        <p>v{offlinePackage.version} 离线包提供商品透视、1688 主图搜索、利润试算和 GPSR 标签导出。自动图搜失败时可下载 JPEG 手动上传。</p>
        <p>v1.1.0 增加品牌和最低跟卖报价识别、三站 VAT 参考税率、企业资料模板管理。</p>
      </details>
      <div className="footer-inner">
        <Brand/><a href={privacyPolicyHref}>隐私政策</a>
        <a href={'mailto:' + siteConfig.supportEmail}>{siteConfig.supportEmail}</a>
      </div>
      <div className="legal"><span>© {siteConfig.buildYear} 四川润林寰宇贸易有限责任公司</span>
        <span>本工具为独立第三方产品。eMAG 与 1688 商标归各自权利人所有。</span>
      </div>
    </div>
  </footer>;
}

export function App() {
  const wechat = useRef<HTMLDialogElement>(null);
  const offline = useRef<HTMLDialogElement>(null);
  const openWechat = () => wechat.current?.showModal();

  return <div id="top">
    <Header onContact={openWechat}/>
    <main>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">专为 eMAG 跨境卖家打造</p>
            <h1>eMAG <span>卖家工具箱</span></h1>
            <h2>从选品到发货，一个插件搞定</h2>
            <p>在 eMAG 批量选品，用主图去 1688 找货。<br/>在浏览器侧栏试算利润，生成 GPSR 标签。</p>
            <div className="actions">
              <a className="button button-primary" href={installUrl}>安装 Chrome 插件 <ArrowUpRight size={19}/></a>
              <a className="button outline" href="#features">查看功能演示 <ArrowDown size={17}/></a>
            </div>
            <button className="offline" onClick={() => offline.current?.showModal()}>无法访问 Chrome 商店？<u>离线安装</u></button>
            <div className="meta">
              <span><Check/>无需注册</span><span><Check/>参数本地保存</span><span><Check/>支持 RO / BG / HU</span>
            </div>
          </div>
          <Demo/>
        </div>
      </section>
      <Features/>
      <Calculator installUrl={installUrl}/>
      <section id="tools" className="section-wrap site-tools">
        <p className="eyebrow">卖家工具与资料</p><h2>按类目核对费用，准备合规标签</h2>
        <div className="tool-links">
          <a href="/tools/commission/">佣金试算与费率说明 <ArrowUpRight size={17}/></a>
          <a href="/tools/fbe-calculator/">FBE 费用估算 <ArrowUpRight size={17}/></a>
          <a href="/guides/gpsr/">GPSR 标签指南 <ArrowUpRight size={17}/></a>
          <a href="/tools/profit-calculator/">打开独立利润计算器 <ArrowUpRight size={17}/></a>
        </div>
      </section>
      <Guide/>
      <FAQ onContact={openWechat}/>
      <section id="install">
        <div className="section-wrap">
          <div><h2>下一件商品，先算清利润</h2><p>安装后打开 eMAG 商品页，在侧栏查看报价、查找货源和试算成本。</p></div>
          <div className="actions">
            <a className="button" href={installUrl} target="_blank" rel="noreferrer">安装 Chrome 插件 <ArrowUpRight size={18}/></a>
            <button className="button outline" onClick={openWechat}><MessageCircle size={18}/>联系微信 / 进卖家群</button>
          </div>
        </div>
      </section>
    </main>
    <Footer/>
    <WechatContactDialog dialogRef={wechat}/>
    <OfflineInstallDialog dialogRef={offline}/>
  </div>;
}
