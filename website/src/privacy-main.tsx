import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowUpRight, Box, Mail, ShieldCheck } from 'lucide-react';
import { siteConfig } from './siteConfig';
import './styles.css';

function PrivacyPage() {
  return <div className="site-shell privacy-page">
    <header className="site-header">
      <a className="brand" href="/" aria-label="返回官网首页"><span className="brand-icon"><Box size={20}/></span><span className="brand-name">eMAG <small>卖家工具箱</small></span></a>
      <a className="privacy-back" href="/"><ArrowLeft size={15}/> 返回首页</a>
    </header>
    <main className="privacy-document section-wrap">
      <p className="eyebrow"><span/> 数据与隐私</p>
      <h1>隐私政策</h1>
      <p className="privacy-updated">更新日期：2026 年 12 月 21 日</p>
      <p className="privacy-intro">本政策说明「eMAG 卖家工具箱」Chrome 浏览器扩展及其品名服务如何处理信息。产品不提供账号体系，官网不使用广告追踪或第三方分析脚本。</p>
      <div className="privacy-owner"><ShieldCheck size={18}/><div><b>服务提供方</b><span>四川润林寰宇贸易有限责任公司</span></div></div>

      <section>
        <h2>1. 浏览器本机保存的信息</h2>
        <p>你填写的企业名称、地址、邮箱、联系人资料、企业模板、商品表单、采购成本、标签草稿和利润试算参数保存在 Chrome 的本地扩展存储中，部分商品参数按商品编码保存在本机。服务提供方不会通过这些本机存储内容建立账号或远程档案。PDF 在你的设备上生成，导出文件由你自行保存。</p>
        <p>你可以在扩展中清空表单中的商品信息、删除已保存的企业模板，或从 Chrome 移除扩展并清除其本地数据。</p>
      </section>
      <section>
        <h2>2. 你主动使用品名提炼与翻译时</h2>
        <p>点击品名提炼或翻译功能后，扩展会将本次处理的商品名称及已知的原文语言发送至 <code>emag.toutouapp.cn</code>，通过阿里云百炼提供的语言模型服务完成推理，具体模型可能随服务优化调整。运营方声明不会将请求内容用于模型训练。请求不会包含你的企业资料、采购成本或店铺账号信息。</p>
        <p>自有服务应用日志记录固定的操作类型、成功或错误状态及耗时，按 UTC 自然日配置保留最近 30 天，且不包含商品名称。云平台、网络接入层和模型服务可能另有日志或数据保存规则，应以相关服务的实际配置及条款为准。</p>
      </section>
      <section>
        <h2>3. 你主动使用 1688 图片搜索时</h2>
        <p>点击图片搜索后，扩展读取当前支持页面的商品主图，并将图片提交给 1688 图片搜索服务。图片不会发送到 eMAG 卖家工具箱的品名服务。图搜所需的临时数据在当前浏览器会话中使用，任务完成后清理。图片的接收和后续处理由 1688 按其服务条款负责。</p>
      </section>
      <section>
        <h2>4. 网页信息读取与扩展权限</h2>
        <p>扩展仅在支持的 eMAG 和 1688 页面运行相关功能。商品透视与批量选品从 eMAG 罗马尼亚、保加利亚和匈牙利站商品页及列表页读取可见商品信息。导入 1688 商品资料需要你主动操作。网页读取结果用于当前浏览器中的工具功能。</p>
        <table className="privacy-permissions">
          <thead><tr><th>权限或站点</th><th>用途</th></tr></thead>
          <tbody>
            <tr><td><code>storage</code></td><td>保存浏览器中的表单、企业模板和试算参数，并临时保存图搜任务数据。</td></tr>
            <tr><td><code>activeTab</code> / <code>scripting</code></td><td>在你主动导入时读取受支持商品页的标题及 1688 商品属性。</td></tr>
            <tr><td><code>sidePanel</code></td><td>在浏览器侧边栏打开卖家工具。</td></tr>
            <tr><td><code>emag.ro</code>、<code>emag.bg</code>、<code>emag.hu</code></td><td>展示商品助手并读取商品信息。</td></tr>
            <tr><td><code>air.1688.com</code> / <code>detail.1688.com</code></td><td>执行你发起的图片搜索，或读取你主动导入的商品标题和属性。</td></tr>
            <tr><td><code>emag.toutouapp.cn</code></td><td>发送你主动发起的品名提炼和翻译请求。</td></tr>
          </tbody>
        </table>
      </section>
      <section>
        <h2>5. 保存期限与数据管理</h2>
        <p>扩展保存在本机的数据由你通过扩展功能或移除扩展进行管理。品名服务请求用于处理当次操作，自有服务应用日志按前述期限清理。如对服务端数据处理有疑问或需要协助，请通过下方联系方式联系我们。</p>
      </section>
      <section>
        <h2>6. 官网与第三方服务</h2>
        <p>官网为静态网站，不设置账号、广告追踪或分析 Cookie。前往 Chrome 应用商店或使用 1688 图片搜索后，相关服务由各自运营方提供并适用其隐私政策。eMAG 和 1688 的商标归各自权利人所有；本扩展是独立第三方卖家辅助工具。</p>
      </section>
      <section><h2>7. 联系方式</h2><p>如对本政策或数据处理有疑问，请联系服务提供方。</p><a className="privacy-contact" href={`mailto:${siteConfig.supportEmail}`}><Mail size={16}/>{siteConfig.supportEmail}<ArrowUpRight size={14}/></a></section>
      <p className="privacy-note">本政策描述产品当前的数据处理设计。第三方平台的保存期限、跨境传输和其他规则以其实际服务及条款为准。</p>
    </main>
    <footer className="site-footer"><div className="section-wrap footer-inner"><a href="/" className="brand footer-brand"><span className="brand-icon"><Box size={18}/></span><span className="brand-name">eMAG <small>卖家工具箱</small></span></a><small className="copyright">© {new Date().getFullYear()} 四川润林寰宇贸易有限责任公司 · <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></small></div></footer>
  </div>;
}

createRoot(document.getElementById('root')!).render(<PrivacyPage/>);
