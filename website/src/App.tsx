import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUpRight, BadgeCheck, Box, Calculator,
  Check, ChevronDown, FileCheck2, Globe2, Menu, MessageCircle, PackageSearch,
  Search, ShieldCheck, Sparkles, X, Image as ImageIcon, Download, Maximize2,
} from 'lucide-react';
import { resolveInstallLink } from './installLink';
import { privacyPolicyHref, siteConfig } from './siteConfig';
import { WechatContactDialog, wechatDialogId } from './WechatContactDialog';

const installUrl = resolveInstallLink(siteConfig.chromeStoreUrl)
  ?? 'https://chromewebstore.google.com/detail/fmmgoccclamilkekkclfbfkladoejdgm?utm_source=item-share-cb';

const offlinePackage = {
  href: '/assets/downloads/eMAG-seller-toolkit-1.1.2-20261225.zip',
  version: '1.1.2',
  updatedAt: '2026 年 12 月 25 日',
};

const offlineSteps = [
  '解压 ZIP 文件',
  <>打开 <code>chrome://extensions</code></>,
  <>开启右上角「开发者模式」</>,
  <>点击「加载已解压的扩展程序」，选中解压目录</>,
];

const previewItems = [
  { id: 'listing', label: '批量选品大表', image: '/assets/previews/batch-listing.png' },
  { id: 'follow', label: '商品跟卖与 1688 搜图', image: '/assets/previews/follow-selling-1688.png' },
  { id: 'profit', label: '利润试算', image: '/assets/previews/profit-calculator.png' },
  { id: 'gpsr', label: 'GPSR 热敏标签', image: '/assets/previews/gpsr-label.png' },
];

function OfflineInstallContent() {
  return <div className="offline-content">
    <p>优先通过 Chrome 应用商店安装，扩展可自动更新。离线包仅用于无法访问商店的网络环境，安装后不会自动更新。</p>
    <a className="offline-download" href={offlinePackage.href} download><Download size={15}/> 下载离线安装包</a>
    <p className="offline-version">版本：{offlinePackage.version} · 更新日期：{offlinePackage.updatedAt}</p>
    <ol>{offlineSteps.map((step, index) => <li key={index}><span>{index + 1}</span>{step}</li>)}</ol>
  </div>;
}

function OfflineInstallDialog({ dialogRef }: { dialogRef: React.RefObject<HTMLDialogElement | null> }) {
  return <dialog className="offline-dialog" ref={dialogRef} aria-labelledby="offline-title" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <button className="offline-close" type="button" aria-label="关闭安装说明" onClick={() => dialogRef.current?.close()}><X size={19}/></button>
    <p className="eyebrow"><span/> 离线安装</p><h2 id="offline-title">安装说明</h2><OfflineInstallContent/>
  </dialog>;
}

function PreviewSection() {
  const [activeId, setActiveId] = useState(previewItems[0].id);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const activePreview = previewItems.find((item) => item.id === activeId) ?? previewItems[0];
  const lightboxRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (lightboxOpen) lightboxRef.current?.showModal();
    else if (lightboxRef.current?.open) lightboxRef.current.close();
  }, [lightboxOpen]);

  return <section className="preview-section section-wrap" aria-labelledby="preview-title">
    <div className="preview-heading"><div><p className="eyebrow"><span/> 工具界面一览</p><h2 id="preview-title">真实界面预览</h2></div><p>切换查看工具的主要工作场景。</p></div>
    <div className="preview-tabs" role="tablist" aria-label="界面预览分类">{previewItems.map((item) => <button key={item.id} type="button" role="tab" aria-selected={activeId === item.id} aria-controls="preview-panel" onClick={() => { setActiveId(item.id); setImageLoaded(false); }}>{item.label}</button>)}</div>
    <div id="preview-panel" className="preview-frame" role="tabpanel" aria-label={activePreview.label}>
      {!imageLoaded && <div className="preview-placeholder"><ImageIcon size={24}/><span>待补充真实界面截图</span><small>{activePreview.image}</small></div>}
      <button className="preview-image-button" type="button" aria-label={`放大查看${activePreview.label}`} onClick={() => setLightboxOpen(true)}>
        <img hidden={!imageLoaded} src={activePreview.image} alt={`${activePreview.label}界面截图`} onLoad={() => setImageLoaded(true)} onError={() => setImageLoaded(false)} />
      </button>
      <span className="preview-zoom-hint" aria-hidden="true"><Maximize2 size={13}/> 点击查看大图 <ArrowUpRight size={13}/></span>
    </div>
    <dialog className="preview-lightbox" ref={lightboxRef} aria-label={`${activePreview.label}放大预览`} onClose={() => setLightboxOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) setLightboxOpen(false); }}>
      <button className="lightbox-close" type="button" aria-label="关闭预览" onClick={() => setLightboxOpen(false)}><X size={20}/></button>
      {imageLoaded ? <img src={activePreview.image} alt={`${activePreview.label}界面截图放大预览`} /> : <div className="preview-placeholder"><ImageIcon size={28}/><span>待补充真实界面截图</span><small>{activePreview.image}</small></div>}
    </dialog>
  </section>;
}

const features = [
  {
    id: 'insight', number: '01', icon: PackageSearch, title: '先看清商品，再做决定',
    description: '在 eMAG 商品页查看价格、品牌和销售方。搜索页与类目页支持批量选品大表，可导出 CSV。',
    details: ['查看 Genius 资格', '区分全新跟卖与 Resigilate 翻新', '批量选品大表导出 CSV', '一键提交主图到 1688 搜索'],
    accent: 'blue',
  },
  {
    id: 'profit', number: '02', icon: Calculator, title: '把成本放进同一张账',
    description: '按售价、采购成本、VAT、佣金、履约和头程费用试算。参数可以调整，结果用来辅助判断。',
    details: ['RO、BG、HU VAT 参考值', 'FBM / FBE 履约参数', 'Easybox 自提柜尺寸检测'],
    accent: 'mint',
  },
  {
    id: 'gpsr', number: '03', icon: FileCheck2, title: '把 GPSR 标签资料整理好',
    description: '保存产品、制造商和 EU REP 资料，预览标签并导出热敏 PDF 或 PNG。',
    details: ['企业资料本机保存', '条码、二维码与追溯信息', '1688 多 SKU 批量导出 70×80 mm 热敏 PDF'],
    accent: 'amber',
  },
];

const questions = [
  {
    question: '插件目前支持哪些 eMAG 站点？',
    answer: '目前已适配 eMAG 核心三站（RO 罗马尼亚 / BG 保加利亚 / HU 匈牙利）商品页及列表页解析，利润试算支持三站税率与成本对照。',
  },
  {
    question: '使用时需要注册账号吗？',
    answer: '不需要账号。企业资料和常用参数保存在浏览器本机。品名提炼与翻译会把本次操作所需的品名和语言发送到服务端处理。',
  },
  {
    question: '1688 图片搜索会上传什么？',
    answer: '只有你主动点击图搜后，插件才会把当前商品主图提交给 1688 图片搜索。图片任务不会上传到本工具箱的服务器。',
  },
  {
    question: 'GPSR 标签可以直接作为合规结论吗？',
    answer: '不能。标签和 DoC 表单用于整理资料与生成草稿，不自动判断法规适用性。请核对产品信息、法规要求及适用市场。',
  },
];

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('');
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    const sections = ['features', 'workflow', 'faq'].map((id) => document.getElementById(id)).filter((section): section is HTMLElement => section !== null);
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((first, second) => second.intersectionRatio - first.intersectionRatio)[0];
      if (visible) setActiveSection(visible.target.id);
    }, { rootMargin: '-90px 0px -58% 0px', threshold: [0, .15, .35, .6] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return <header className="site-header">
    <a className="brand" href="#top" onClick={closeMenu} aria-label="eMAG 卖家工具箱首页">
      <span className="brand-icon"><Box size={20} strokeWidth={2.2}/></span>
      <span className="brand-name">eMAG <small>卖家工具箱</small></span>
    </a>
    <button className="menu-toggle" type="button" aria-label={menuOpen ? '关闭菜单' : '打开菜单'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
      {menuOpen ? <X size={20}/> : <Menu size={20}/>}
    </button>
    <nav className={menuOpen ? 'main-nav open' : 'main-nav'} aria-label="主导航">
      <a className={activeSection === 'features' ? 'active' : ''} aria-current={activeSection === 'features' ? 'location' : undefined} href="#features" onClick={closeMenu}>功能</a>
      <a className={activeSection === 'workflow' ? 'active' : ''} aria-current={activeSection === 'workflow' ? 'location' : undefined} href="#workflow" onClick={closeMenu}>工作流程</a>
      <a className={activeSection === 'faq' ? 'active' : ''} aria-current={activeSection === 'faq' ? 'location' : undefined} href="#faq" onClick={closeMenu}>常见问题</a>
      <a className="nav-contact" href="#install" onClick={closeMenu}>联系我们</a>
    </nav>
    <a className="header-action" href={installUrl}>
      安装插件 <ArrowUpRight size={16}/>
    </a>
  </header>;
}

function ProductPreview() {
  return <div className="browser-scene" aria-label="eMAG 卖家工具箱侧栏界面示意">
    <div className="browser-window">
      <div className="browser-topbar">
        <div className="window-controls"><i/><i/><i/></div>
        <div className="address-bar"><ShieldCheck size={12}/> www.emag.ro / categorie / produs</div>
        <div className="browser-extension"><span>e</span></div>
      </div>
      <div className="browser-content">
        <div className="mock-store">
          <div className="store-topline"><span>eMAG</span><span>搜索商品 · ⌕</span><span>RO · ⌄</span></div>
          <div className="store-body">
            <div className="store-image"><div className="product-illustration"><div className="product-cap"/><div className="product-bottle"/><div className="product-label"/></div></div>
            <div className="store-product-copy">
              <span className="store-category">Îngrijire personală / Îngrijirea părului</span>
              <h3>Șampon nutritiv pentru îngrijire zilnică</h3>
              <div className="rating">★★★★★ <span>4.8 · 128 recenzii</span></div>
              <strong>89<sup>99</sup> <small>RON</small></strong>
              <p>Vândut de <b>eMAG</b> · Livrare rapidă</p>
            </div>
          </div>
        </div>
        <aside className="mock-sidebar">
          <div className="mock-brand"><span className="mock-logo"><Box size={16}/></span><span><b>eMAG</b><small>卖家工具箱</small></span><span className="mock-more">···</span></div>
          <div className="mock-tabs"><span className="active">商品透视</span><span>GPSR 标签</span></div>
          <section className="mock-section">
            <div className="mock-title">当前商品 <span className="state-ok"><i/> 已读取页面</span></div>
            <div className="mock-item">
              <div className="mock-thumb"><div className="mini-bottle"/></div>
              <div><b>Șampon nutritiv pentru îngrijire zilnică</b><strong>89.99 <small>RON</small></strong></div>
            </div>
            <dl className="mock-facts"><div><dt>品牌</dt><dd>未识别</dd></div><div><dt>销售方</dt><dd>eMAG</dd></div><div><dt>其他报价</dt><dd>3 个</dd></div></dl>
            <div className="mock-search"><Search size={13}/> 一键 1688 搜同款货源 <ArrowUpRight size={12}/></div>
          </section>
          <section className="mock-profit">
            <div className="mock-title">利润试算 <span>RON</span></div>
            <div className="mock-result"><span>预估净利润</span><b>¥ 42.80 <small>微利</small></b><div className="mock-meter"><i/></div><small>净利率 18.6%</small></div>
            <div className="mock-fields"><span>销售价 · 89.99 RON</span><span>采购成本 · 28 RMB</span></div>
          </section>
          <div className="mock-footer"><Check size={11}/> 本地保存 <ShieldCheck size={11}/> 隐私存储</div>
        </aside>
      </div>
    </div>
    <div className="scene-label"><span className="scene-mark"><Sparkles size={15}/></span><span><b>浏览器侧栏</b><small>界面示意 · 演示商品数据</small></span><span className="scene-arrow"><ArrowDown size={15}/></span></div>
  </div>;
}

function FeatureVisual({ id }: { id: string }) {
  if (id === 'insight') return <div className="feature-visual insight-visual" aria-hidden="true">
    <div className="visual-heading"><span>商品概览</span><span className="visual-dot"/></div>
    <div className="visual-product"><div className="visual-thumb"><div className="mini-bottle"/></div><div><small>eMAG 商品 · RO</small><b>护发洗护套装</b></div><strong>89.99 <small>RON</small></strong></div>
    <div className="visual-data"><span><small>销售方</small><b>eMAG</b></span><span><small>其他报价</small><b>3 个</b></span><span><small>品牌</small><b>未识别</b></span></div>
    <div className="visual-action"><Search size={14}/> 1688 图片搜索 <ArrowUpRight size={14}/></div>
  </div>;
  if (id === 'profit') return <div className="feature-visual profit-visual" aria-hidden="true">
    <div className="visual-heading"><span>利润试算</span><span>RON → RMB</span></div>
    <div className="profit-figure"><small>预计净利润</small><b>¥ 42.80</b><span>微利 · 18.6%</span></div>
    <div className="profit-bars"><span style={{ height: '78%' }}/><span style={{ height: '56%' }}/><span style={{ height: '43%' }}/><span style={{ height: '29%' }}/><span style={{ height: '18%' }}/></div>
    <div className="profit-legend"><span><i/>销售收入</span><span><i/>采购与履约成本</span></div>
  </div>;
  return <div className="feature-visual label-visual" aria-hidden="true">
    <div className="label-paper"><div className="label-paper-head"><Box size={15}/><b>产品追溯信息</b><span>GPSR</span></div><div className="label-rule"/><p>产品名称 <b>护发洗护套装</b></p><p>型号 / 批次 <b>HC-2026 / B24018</b></p><p>制造商 <b>Manufacturer name</b></p><p>EU REP <b>Representative details</b></p><div className="label-code"><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/></div><small>5901234123457</small></div>
    <div className="label-export"><Check size={13}/> 热敏打印 PDF 已就绪</div>
  </div>;
}

function FeatureSection() {
  return <section id="features" className="features-section section-wrap">
    <div className="section-intro reveal">
      <p className="eyebrow"><span/> 工具按工作顺序展开</p>
      <h2>从看商品，<br/>到准备发货。</h2>
      <p className="section-lead">把选品判断、成本试算和标签资料，放进一套浏览器工具里。</p>
    </div>
    <div className="feature-list">
      {features.map(({ id, number, icon: Icon, title, description, details, accent }) => <article className={`feature-row ${accent} reveal`} id={id} key={id}>
      <div className="feature-copy"><div className="feature-index"><span>{number}</span><Icon size={18}/></div><h3>{title}</h3><p>{description}</p><ul>{details.map((detail) => <li className={detail.includes('Resigilate') || detail.includes('CSV') || detail.includes('70×80') ? 'feature-highlight' : ''} key={detail}><Check size={14}/>{detail}</li>)}</ul></div>
        <FeatureVisual id={id}/>
      </article>)}
    </div>
  </section>;
}

function Workflow() {
  const steps = [
    ['01', '打开商品页', '在 eMAG 三站打开商品详情，或在搜索页和类目页批量选品。'],
    ['02', '判断与试算', '核对报价、填写采购成本和运费，查看可调整参数下的利润结果。'],
    ['03', '准备资料', '在 GPSR 工作区整理标签资料，预览后导出 PDF 或 PNG。'],
  ];
  return <section id="workflow" className="workflow-section">
    <div className="section-wrap workflow-inner">
      <div className="workflow-heading reveal"><p className="eyebrow"><span/> 一个连续的工作流</p><h2>少一点来回切换。<br/><em>多一点判断依据。</em></h2></div>
      <div className="workflow-steps">{steps.map(([number, title, text]) => <article className="workflow-step reveal" key={number}><span className="step-number">{number}</span><div><h3>{title}</h3><p>{text}</p></div><ArrowRight size={17} aria-hidden="true"/></article>)}</div>
      <div className="workflow-note"><ShieldCheck size={17}/><p>常用参数和企业资料保存在本机。利润与标签结果需要按实际业务情况核对。</p></div>
    </div>
  </section>;
}

function InstallSection({ onOpenWechat }: { onOpenWechat: () => void }) {
  return <section id="install" className="install-section">
    <div className="section-wrap install-inner reveal">
      <div><p className="eyebrow"><span/> Chrome 浏览器扩展</p><h2>把工作台，放到商品旁边。</h2><p>安装后打开支持的 eMAG 商品页，即可开始使用。</p></div>
      <div className="install-actions">
        <div className="install-buttons">
          <a className="button button-light" href={installUrl} target="_blank" rel="noreferrer">安装 Chrome 插件 <ArrowUpRight size={17}/></a>
          <button className="button install-wechat-button" type="button" aria-haspopup="dialog" aria-controls={wechatDialogId} onClick={onOpenWechat}>
            <MessageCircle size={16} aria-hidden="true"/> 联系微信 / 进卖家群
          </button>
        </div>
        <a className="text-link" href="#workflow">先了解使用说明 <ArrowDown size={14}/></a>
      </div>
    </div>
  </section>;
}

function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  return <section id="faq" className="faq-section section-wrap">
    <div className="faq-heading reveal">
      <p className="eyebrow"><span/> 你可能想了解</p>
      <h2>常见问题</h2>
    </div>
    <div className="faq-list">
      {[...questions, { question: '目前支持哪些浏览器？', answer: '目前仅完成桌面端 Google Chrome 的适配与测试，其他浏览器后续视需求评估。' }, { question: '目前收费吗？', answer: <>{/* 待按实际口径确认后替换此占位文案。 */}当前使用方式与收费安排请以实际发布说明为准，具体口径待确认。</> }, { question: '无法访问 Chrome 应用商店怎么安装？', answer: <OfflineInstallContent/> }].map(({ question, answer }, index) => {
        const isExpanded = openIndex === index;
        const answerId = `faq-answer-${index + 1}`;
        return <article className="faq-item" key={question}>
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={answerId}
            onClick={() => setOpenIndex((currentIndex) => currentIndex === index ? null : index)}
          >
            <span>{question}</span>
            <ChevronDown size={18} aria-hidden="true"/>
          </button>
          <p id={answerId} hidden={!isExpanded}>{answer}</p>
        </article>;
      })}
    </div>
  </section>;
}

function Footer() {
  return <footer className="site-footer"><div className="section-wrap footer-inner">
    <div className="footer-top">
      <div className="footer-identity">
        <a className="brand footer-brand" href="#top"><span className="brand-icon"><Box size={18}/></span><span className="brand-name">eMAG <small>卖家工具箱</small></span></a>
        <p>面向 eMAG 跨境卖家的浏览器工具。</p>
      </div>
      <div className="footer-links">
        <a href={privacyPolicyHref}>隐私政策</a>
        {/* 企业域名邮箱确认后，可在站点环境配置中替换当前联系邮箱。 */}
        <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>
      </div>
    </div>
    <div className="footer-bottom">
      <small className="copyright">© {new Date().getFullYear()} 四川润林寰宇贸易有限责任公司</small>
      <small className="trademark">eMAG 与 1688 为各自权利人的商标。本工具为独立第三方产品。</small>
    </div>
  </div></footer>;
}

export function App() {
  const wechatDialog = useRef<HTMLDialogElement>(null);
  const offlineDialog = useRef<HTMLDialogElement>(null);
  const openWechat = () => wechatDialog.current?.showModal();
  const openOffline = () => offlineDialog.current?.showModal();

  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>('.reveal');
    if (!('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return <div id="top" className="site-shell">
    <Header/>
    <main>
      <section className="hero-section">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow hero-eyebrow"><span/> eMAG 跨境运营工具</p>
            <h1>eMAG<br/><em>卖家工具箱</em></h1>
            <p className="hero-lead">看懂商品，算清利润，<br className="desktop-break"/>把 GPSR 标签准备好。</p>
            <div className="hero-actions"><div className="hero-primary-group"><a className="button button-primary" href={installUrl}>安装 Chrome 插件 <ArrowUpRight size={17}/></a><button className="offline-text-link" type="button" onClick={openOffline}>无法访问 Chrome 商店？离线安装</button></div><a className="hero-secondary" href="#features">认识工具 <ArrowDown size={15}/></a></div>
            <div className="hero-meta"><span><Check size={13}/> 无需注册账号</span><i/><span><ShieldCheck size={13}/> 参数本机保存</span></div>
          </div>
          <ProductPreview/>
        </div>
        <div className="hero-foot"><span>eMAG 卖家运营工具</span><span>罗马尼亚 · 匈牙利 · 保加利亚 <Globe2 size={13}/></span></div>
      </section>
      <FeatureSection/>
      <PreviewSection/>
      <Workflow/>
      <section className="privacy-band"><div className="section-wrap privacy-inner reveal"><div className="privacy-icon"><BadgeCheck size={22}/></div><div><p className="eyebrow">透明的数据处理</p><h2>资料留在你的浏览器。<br/>需要处理时，再明确发送。</h2><p>企业资料和参数保存在本机。品名处理只发送本次使用的品名，图片只在主动搜索时提交给 1688。</p></div><a href={privacyPolicyHref}>阅读隐私政策 <ArrowUpRight size={16}/></a></div></section>
      <FAQ/>
      <InstallSection onOpenWechat={openWechat}/>
    </main>
    <Footer/>
    <WechatContactDialog dialogRef={wechatDialog}/>
    <OfflineInstallDialog dialogRef={offlineDialog}/>
  </div>;
}
