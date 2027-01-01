import { ArrowLeft, ArrowUpRight, Mail, ShieldCheck } from 'lucide-react';
import { siteConfig } from './siteConfig';

export function PrivacyPage() {
  return <div className="site-shell privacy-page">
    <header className="site-header">
      <a className="brand" href="/" aria-label="返回官网首页"><img width="38" height="38" src="/assets/mark.svg" alt=""/>eMAG 卖家工具箱</a>
      <a className="privacy-back" href="/"><ArrowLeft size={15}/> 返回首页</a>
    </header>
    <main className="privacy-document section-wrap">
      <p className="eyebrow"><span/> 数据与隐私</p>
      <h1>隐私政策</h1>
      <p className="privacy-updated">更新日期：2027 年 1 月 1 日</p>
      <p className="privacy-intro">本政策说明「eMAG 卖家工具箱」官网、Chrome 浏览器扩展、账号及品名服务如何处理信息。基础工具无需注册，官网不使用广告追踪或第三方分析脚本。</p>
      <div className="privacy-owner"><ShieldCheck size={18}/><div><b>服务提供方</b><span>四川润林寰宇贸易有限责任公司</span></div></div>

      <section>
        <h2>1. 账号与短信验证</h2>
        <p>你主动注册或登录时，我们处理国际格式手机号、你提交的密码及密码哈希、登录设备名称、会话创建和最近使用时间。密码通过 HTTPS 发送，仅以 Argon2 哈希保存在服务端。短信验证码用于注册、短信登录或重置密码，仅以带密钥的哈希保存，5 分钟失效且最多尝试 5 次。短信由阿里云短信服务（Dysmsapi）发送，服务商按其服务条款处理接收号码和短信内容。重发间隔为 60 秒，来源每小时最多 10 次，每日总量受服务端预算限制。发送失败或超时也会占用间隔和当日预算，以避免重复计费。</p>
        <p>账号会话有效期为 12 小时。重置密码会撤销该账号所有设备会话。你可在<a href="/account/">用户中心</a>查看设备、退出单台或全部设备，也可删除账号。删除账号会移除手机号和密码并撤销会话，安全审计记录去标识化保留。适用法律要求保留的权益或交易记录按相应期限处理。</p>
      </section>
      <section>
        <h2>2. 浏览器本机保存的信息</h2>
        <p>你填写的企业名称、地址、邮箱、联系人资料、企业模板、商品表单、采购成本、标签草稿和利润试算参数保存在 Chrome 的本地扩展存储中，部分商品参数按商品编码保存在本机。服务提供方不会通过这些本机存储内容建立账号或远程档案。PDF 在你的设备上生成，导出文件由你自行保存。</p>
        <p>你可以在扩展中清空表单中的商品信息、删除已保存的企业模板，或从 Chrome 移除扩展并清除其本地数据。</p>
      </section>
      <section>
        <h2>3. 你主动使用品名提炼与翻译时</h2>
        <p>在官网 GPSR 标签生成器或扩展中点击品名提炼、翻译功能后，产品会将本次处理的商品名称及已知的原文语言发送至 <code>emag.toutouapp.cn</code>，通过阿里云百炼提供的语言模型服务完成推理，具体模型可能随服务优化调整。运营方声明不会将请求内容用于模型训练。请求不会包含你的企业资料、采购成本或店铺账号信息。官网的商品表单和企业模板按原设计保存在当前浏览器，本机完成标签预览与导出。</p>
        <p>自有服务应用日志记录固定的操作类型、成功或错误状态及耗时，按 UTC 自然日配置保留最近 30 天，且不包含商品名称。云平台、网络接入层和模型服务可能另有日志或数据保存规则，应以相关服务的实际配置及条款为准。</p>
      </section>
      <section>
        <h2>4. 你主动使用 1688 图片搜索时</h2>
        <p>点击图片搜索后，扩展读取当前支持页面的商品主图，并将图片提交给 1688 图片搜索服务。图片不会发送到 eMAG 卖家工具箱的品名服务。图搜所需的临时数据在当前浏览器会话中使用，任务完成后清理。图片的接收和后续处理由 1688 按其服务条款负责。</p>
      </section>
      <section>
        <h2>5. 网页信息读取与扩展权限</h2>
        <p>扩展仅在支持的 eMAG 和 1688 页面运行相关功能。商品透视与批量选品从 eMAG 罗马尼亚、保加利亚和匈牙利站商品页及列表页读取可见商品信息。导入 1688 商品资料需要你主动操作。网页读取结果用于当前浏览器中的工具功能。</p>
        <table className="privacy-permissions">
          <thead><tr><th>权限或站点</th><th>用途</th></tr></thead>
          <tbody>
            <tr><td><code>storage</code></td><td>保存浏览器中的表单、企业模板和试算参数，并临时保存图搜任务数据。</td></tr>
            <tr><td><code>activeTab</code> / <code>scripting</code></td><td>在你主动导入时读取受支持商品页的标题及 1688 商品属性。</td></tr>
            <tr><td><code>sidePanel</code></td><td>在浏览器侧边栏打开卖家工具。</td></tr>
            <tr><td><code>emag.ro</code>、<code>emag.bg</code>、<code>emag.hu</code></td><td>展示商品助手并读取商品信息。</td></tr>
            <tr><td><code>air.1688.com</code> / <code>detail.1688.com</code></td><td>执行你发起的图片搜索，或读取你主动导入的商品标题和属性。</td></tr>
            <tr><td><code>emag.toutouapp.cn</code></td><td>接收官网或扩展中你主动发起的品名提炼和翻译请求。</td></tr>
          </tbody>
        </table>
      </section>
      <section>
        <h2>6. 保存期限与数据管理</h2>
        <p>扩展保存在本机的数据由你通过扩展功能或移除扩展进行管理。品名服务请求用于处理当次操作，自有服务应用日志按前述期限清理。如对服务端数据处理有疑问或需要协助，请通过下方联系方式联系我们。</p>
      </section>
      <section>
        <h2>7. 官网与第三方服务</h2>
        <p>官网试算和标签排版在本机完成。跨工具带入的费用在当前标签页临时保存，读取后移除。主动保存的企业模板保留在此浏览器，可在标签工具删除或清除站点数据。官网与插件的资料不自动同步。账号登录仅使用用于身份验证与 CSRF 防护的必要 Cookie，不设置广告追踪或分析 Cookie。前往 Chrome 应用商店或使用 1688 图片搜索后，相关服务由各自运营方提供并适用其隐私政策。eMAG 和 1688 的商标归各自权利人所有；本扩展是独立第三方卖家辅助工具。</p>
      </section>
      <section><h2>8. 联系方式</h2><p>如对本政策或数据处理有疑问，请联系服务提供方。</p><a className="privacy-contact" href={`mailto:${siteConfig.supportEmail}`}><Mail size={16}/>{siteConfig.supportEmail}<ArrowUpRight size={14}/></a></section>
      <p className="privacy-note">本政策描述产品当前的数据处理设计。第三方平台的保存期限、跨境传输和其他规则以其实际服务及条款为准。</p>
    </main>
    <footer className="site-footer"><div className="section-wrap footer-inner"><a href="/" className="brand footer-brand"><img width="38" height="38" src="/assets/mark.svg" alt=""/>eMAG 卖家工具箱</a><small className="copyright">© {siteConfig.buildYear} 四川润林寰宇贸易有限责任公司 · <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></small></div></footer>
  </div>;
}

