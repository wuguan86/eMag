import { lazy, Suspense } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { FeeWorkspace } from './FeeWorkspace';
import { publicPages, type PublicPage } from './publicPages';
import { ToolLinks } from './ToolLinks';
import { ProfitMethod } from './Calculator';

const LabelWorkspace = lazy(() => import('./LabelWorkspace'));
type ToolPageType = Exclude<PublicPage['id'], 'home' | 'privacy'>;
const pageContent: Record<'commission' | 'fbe' | 'gpsr', { title: string; sections: Array<{ heading: string; paragraphs: string[] }> }> = {
  commission: {
    title: 'eMAG 类目佣金与费用试算说明',
    sections: [
      { heading: '佣金公式与示例', paragraphs: ['平台佣金 = 含税售价 ÷（1 + VAT 税率）× 平台佣金率。假设含税售价为 121 RON、VAT 税率为 21%、平台佣金率为 16%，不含税售价为 100 RON，预计佣金为 16 RON。', '请在对应站点的卖家后台或商家合同中核对类目费率，再将费率填入上方计算器。'] },
      { heading: '参考税率与输入边界', paragraphs: ['RO、BG、HU 只提供站点税率参考。试算使用当地币种，BG 默认 EUR；明确标注 BGN 的历史数据单独处理，不把 BGN 当作 EUR。', 'FBE、广告、Genius、仓储、退货及结汇成本受合同、履约选择和商品情况影响。把合同金额分别输入费用项，再查看人民币利润和含税净利率。'] },
      { heading: '继续计算', paragraphs: ['独立利润计算器在当前浏览器完成计算，提供费用明细与目标利润率对应的最高采购价。'] },
    ],
  },
  fbe: {
    title: 'eMAG FBE 履约费试算指南',
    sections: [
      { heading: '先确认站点和计费条件', paragraphs: ['FBE 履约费可能受站点、包装尺寸、计费重量、服务类型和费率有效期影响。本页仅对 RO 自动估算，其他站点请使用合同金额。', '优先使用对应站点最新合同、后台费用说明或已完成结算的订单核对单件订单处理费、退回费与销毁费。将人民币头程费用单独输入利润工具。'] },
      { heading: '尺寸估算', paragraphs: ['本工具只在 RO 使用当前内置的 RON 尺寸档位估算，并显示 PLC 与重量档。BG 与 HU 页面要求手动输入当地 FBE 费用。尺寸档位未匹配时也需要手动填写。', '仓储费另受入仓时长、体积和季节影响。未确认的站点费率需要在利润表单中填写当地币种金额。'] },
      { heading: '单件履约费公式与示例', paragraphs: ['同一商品的结算单若已列明一批商品的履约费，可用单件履约费 = 同批履约费合计 ÷ 同批商品件数。假设 3 件商品合计收取 24 RON 履约费，可在利润计算器中填入 8 RON。此处数值仅用于演示。'] },
      { heading: '开始试算', paragraphs: ['打开独立利润计算器，选择 RO、BG 或 HU，输入当地售价、人民币采购与头程、VAT、汇率和已经核实的当地费用。'] },
    ],
  },
  gpsr: {
    title: 'GPSR 商品安全与标签准备指南',
    sections: [
      { heading: '先整理产品与经营者资料', paragraphs: ['准备准确的产品名称、型号、批次或序列号、制造商联系信息，以及按产品和销售市场确认的欧盟责任人信息。要求和标注位置取决于适用法规及具体产品。', '标签空间有限时，仍应保证关键安全信息和经营者信息可以识读。包装、产品本体和线上商品页面承担的义务可能不同，需要结合适用规则核对。'] },
      { heading: '区分不同合规制度', paragraphs: ['GPSR 聚焦一般产品安全、追溯和相关经营者责任。CE 只适用于适用欧盟协调法规且满足对应要求的产品，不能作为通用质量标记。', 'EPR 与 WEEE 涉及特定国家的生产者责任和品类义务，不能替代 GPSR 产品安全要求。不要把缺少产品依据的图标、认证或材料声明放入标签。'] },
      { heading: '核对法规与标签内容', paragraphs: ['在欧盟法律数据库和销售目的国主管部门资料中查找与你产品类别、经济运营者、线上展示及销售市场相关的现行法规和指南。记录来源、适用市场及核对日期。', '本指南最后核对日期为 2026 年 12 月 30 日。法规、主管部门解释及平台执行要求可能更新，请在发售前再次核实。'] },
      { heading: '准备可编辑标签草稿', paragraphs: ['官网和插件均支持本机整理品名、型号、批次及经营者资料，预览后导出标签文件。生成文件前应逐项核对资料、语言、联系电话、警示与法规适用性。'] },
      { heading: '追溯标签填写示例', paragraphs: ['例如，某示例商品的型号为 L-01，生产批次为 2026-12-A，可在标签中分别标注「型号：L-01」和「批次：2026-12-A」。制造商和适用的欧盟责任人应填写可用于联系的真实信息，警示语按商品和销售市场确定。'] },
    ],
  },
};

const questions = {
  storage: [
    ['仓储费怎样估算？', '单件体积（m³）× 对应季节与库龄的每日单价 × 超过 30 天的天数。例如库龄 60 天，计费 30 天。'],
    ['整批费用如何计算？', '单件试算额乘以同规格库存件数，跨季、跨库龄的实际账单请另行核实。'],
  ],
  genius: [
    ['涨价一定能提高利润吗？', '按 RO 参考档位，售价从 74.99 涨到 75 RON 时，费用从 5 涨至 8 RON。请结合利润工具重新核算。'],
    ['多件合单如何处理？', '参考表按单件试算，合单请切换为手动填写单件分摊额。'],
  ],
  label: [
    ['需要上传企业资料吗？', '无需上传。保存的模板只在当前浏览器可用，清除站点数据会删除模板。'],
    ['打印前要核对什么？', '核对三语品名、经营者、型号、批次、追溯码和警示。按实际尺寸试打并扫码确认，本工具不提供合规认证。'],
  ],
  profit: [
    ['保加利亚站的历史 BGN 报价怎么处理？', '官网 BG 站按 EUR 试算。请核对金额的原始币种，再输入已经确认的 EUR 售价和 EUR 兑人民币汇率。'],
    ['最高采购价是怎么得出的？', '把目标含税净利率乘以折合人民币的含税销售收入，得到所需利润，再从扣除采购成本前的利润中减去该金额。结果按分向下取整，并代回公式验证。'],
  ],
  commission: [
    ['平台佣金率从哪里确认？', '用对应站点的卖家合同或卖家后台费率核对适用类目，再把百分比填入利润计算器。'],
    ['可以用含税售价直接乘平台佣金率吗？', '本计算器以不含税售价为佣金基数，先用含税售价除以（1 + VAT 税率），再乘平台佣金率。'],
  ],
  fbe: [
    ['可以用罗马尼亚站的档位估算 BG 或 HU 吗？', 'BG 和 HU 请按对应站点合同或实际结算填写 EUR 或 HUF 的单件费用。'],
    ['头程费用填在哪里？', '先在「商品与包装」填写件数及单件规格，再到「头程费用」选择按重量、按体积或一口价。头程用人民币，FBE 履约费用站点当地币种。'],
  ],
  gpsr: [
    ['标签中的批次或序列号怎么填？', '填写企业实际使用的追溯标识，确保能够对应到采购、生产或销售记录。'],
    ['导出标签后还需要核对什么？', '核对产品型号和批次、经营者联系方式、适用语言与警示，以及标签是否可读。'],
  ],
} as const;

function ToolQuestions({ type }: { type: ToolPageType }) {
  return <section className="tool-questions" aria-labelledby="tool-questions-title">
    <h2 id="tool-questions-title">常见问题</h2>
    {questions[type].map(([question, answer]) => <details key={question}>
      <summary>{question}<ChevronDown size={17} aria-hidden="true"/></summary>
      <p>{answer}</p>
    </details>)}
  </section>;
}

export function ToolPage({ type, installUrl }: { type: ToolPageType; installUrl: string }) {
  const page = publicPages.find(item => item.id === type)!;
  const guide = type === 'gpsr';
  const article = type === 'commission' || type === 'fbe' || type === 'gpsr' ? pageContent[type] : null;
  return <div className="tool-page">
    <header className="site-header tool-header">
      <a className="brand" href="/"><img src="/assets/mark.svg" width="32" alt=""/>eMAG 卖家工具箱</a>
      <a className="button button-primary" href={installUrl}>安装插件 <ArrowUpRight size={17}/></a>
    </header>
    <main>
      <section className="section-wrap work-intro">
        <ToolLinks current={type}/>
        <h1>{guide ? pageContent.gpsr.title : page.title.split('｜')[0]}</h1>
        <p>{page.description}</p>
      </section>
      {type === 'label' ? <Suspense fallback={<p className="section-wrap">正在加载本地标签编辑器…</p>}><LabelWorkspace/></Suspense>
        : !guide && <FeeWorkspace tool={type}/>}
      <article className="section-wrap tool-article">
        {type === 'profit' && <>
          <h2>完整费用口径</h2>
          <p>从不含税售价中扣除佣金、广告、履约、仓储与 Genius 费用，再扣除结汇和退货损耗，折算人民币后减去采购与头程。以下为仅填履约费的简化示例。</p>
          <ProfitMethod/>
        </>}
        {article && !guide && <h2>{article.title}</h2>}
        {article?.sections.map(({ heading, paragraphs }) => <section key={heading}>
          <h2>{heading}</h2>{paragraphs.map(text => <p key={text}>{text}</p>)}
        </section>)}
        <ToolQuestions type={type}/>
        {guide && <>
          <p className="tool-related"><a className="link" href="https://eur-lex.europa.eu/eli/reg/2023/988/oj">GPSR 欧盟法规 2023/988</a></p>
          <a className="button button-primary" href="/tools/gpsr-label/">在线制作 GPSR 标签 →</a>
        </>}
        {type === 'label' && <p>字体许可 <a className="link" href="/licenses/Noto-OFL.txt">Noto Sans</a> · <a className="link" href="/licenses/Droid-NOTICE.txt">Droid Sans Fallback</a></p>}
      </article>
    </main>
    <footer className="tool-footer"><a href="/">返回首页</a> <a href="/privacy.html">隐私政策</a></footer>
  </div>;
}
