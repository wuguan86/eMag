import { ArrowLeft, ArrowUpRight, ChevronDown } from 'lucide-react';
import { Calculator } from './Calculator';

type ToolPageType = 'profit' | 'commission' | 'fbe' | 'gpsr';
const pageContent: Record<Exclude<ToolPageType, 'profit'>, { title: string; description: string; sections: Array<{ heading: string; paragraphs: string[] }> }> = {
  commission: {
    title: 'eMAG 类目佣金与费用试算说明',
    description: '按站点商品售价和合同佣金率估算利润，并了解费率数据的适用边界。',
    sections: [
      { heading: '佣金公式与示例', paragraphs: ['平台佣金 = 含税售价 ÷（1 + VAT 税率）× 合同佣金率。假设含税售价为 121 RON、VAT 为 21%、合同佣金率为 16%，不含税售价为 100 RON，预计佣金为 16 RON。', '仓库现有类目表的来源、适用站点、有效日期和公开展示授权尚未核实。当前页面不提供该表的查询结果或费率承诺，请对照你的商家合同填写佣金比例。'] },
      { heading: '参考税率与输入边界', paragraphs: ['RO、BG、HU 只提供站点税率参考。试算使用当地币种，BG 默认 EUR；明确标注 BGN 的历史数据单独处理，不把 BGN 当作 EUR。', 'FBE、广告、Genius、仓储、退货及结汇成本受合同、履约选择和商品情况影响。把合同金额分别输入费用项，再查看人民币利润和含税净利率。'] },
      { heading: '继续计算', paragraphs: ['独立利润计算器在当前浏览器完成计算，提供费用明细与目标利润率对应的最高采购价。'] },
    ],
  },
  fbe: {
    title: 'eMAG FBE 履约费试算指南',
    description: '按商品所在站点填写包装尺寸、重量和实际履约费，核对 FBE 履约成本对利润的影响。',
    sections: [
      { heading: '先确认站点和计费条件', paragraphs: ['FBE 履约费可能受站点、包装尺寸、计费重量、服务类型和费率有效期影响。当前仓库中的尺寸分档资料不能证明覆盖 BG 或 HU，因此本页不将 RON 档位换算成 EUR 或 HUF。', '优先使用对应站点最新合同、后台费用说明或已完成结算的订单核对单件订单处理费、退回费与销毁费。将人民币头程费用单独输入利润工具。'] },
      { heading: '使用插件的尺寸估算', paragraphs: ['插件只在 RO 使用当前内置的 RON 尺寸档位估算，并显示 PLC 与重量档。BG 与 HU 页面要求手动输入当地 FBE 费用。尺寸档位未匹配时也需要手动填写。', '仓储费另受入仓时长、体积和季节影响。未确认的站点费率需要在利润表单中填写当地币种金额。'] },
      { heading: '单件履约费公式与示例', paragraphs: ['同一商品的结算单若已列明一批商品的履约费，可用单件履约费 = 同批履约费合计 ÷ 同批商品件数。假设 3 件商品合计收取 24 RON 履约费，可在利润计算器中填入 8 RON。此处数值仅用于演示。'] },
      { heading: '开始试算', paragraphs: ['打开独立利润计算器，选择 RO、BG 或 HU，输入当地售价、人民币采购与头程、VAT、汇率和已经核实的当地费用。'] },
    ],
  },
  gpsr: {
    title: 'GPSR 商品安全与标签准备指南',
    description: '整理 GPSR 相关经营者、产品追溯和安全警示资料，并区分 GPSR、CE、EPR 与 WEEE 的适用范围。',
    sections: [
      { heading: '先整理产品与经营者资料', paragraphs: ['准备准确的产品名称、型号、批次或序列号、制造商联系信息，以及按产品和销售市场确认的欧盟责任人信息。要求和标注位置取决于适用法规及具体产品。', '标签空间有限时，仍应保证关键安全信息和经营者信息可以识读。包装、产品本体和线上商品页面承担的义务可能不同，需要结合适用规则核对。'] },
      { heading: '区分不同合规制度', paragraphs: ['GPSR 聚焦一般产品安全、追溯和相关经营者责任。CE 只适用于适用欧盟协调法规且满足对应要求的产品，不能作为通用质量标记。', 'EPR 与 WEEE 涉及特定国家的生产者责任和品类义务，不能替代 GPSR 产品安全要求。不要把缺少产品依据的图标、认证或材料声明放入标签。'] },
      { heading: '核对法规与标签内容', paragraphs: ['在欧盟法律数据库和销售目的国主管部门资料中查找与你产品类别、经济运营者、线上展示及销售市场相关的现行法规和指南。记录来源、适用市场及核对日期。', '本指南最后核对日期为 2026 年 12 月 30 日。法规、主管部门解释及平台执行要求可能更新，请在发售前再次核实。'] },
      { heading: '准备可编辑标签草稿', paragraphs: ['Chrome 插件允许本机整理品名、型号、批次及经营者资料，预览后导出标签文件。生成文件前应逐项核对资料、语言、联系电话、警示与法规适用性。'] },
      { heading: '追溯标签填写示例', paragraphs: ['例如，某示例商品的型号为 L-01，生产批次为 2026-12-A，可在标签中分别标注「型号：L-01」和「批次：2026-12-A」。制造商和适用的欧盟责任人应填写可用于联系的真实信息，警示语按商品和销售市场确定。'] },
    ],
  },
};

const questions = {
  profit: [
    ['保加利亚站的历史 BGN 报价怎么处理？', '官网 BG 站按 EUR 试算。请核对金额的原始币种，再输入已经确认的 EUR 售价和 EUR 兑人民币汇率。'],
    ['最高采购价是怎么得出的？', '把目标含税净利率乘以折合人民币的含税销售收入，得到所需利润，再从扣除采购成本前的利润中减去该金额。结果按分向下取整，并代回公式验证。'],
  ],
  commission: [
    ['佣金率从哪里确认？', '用对应站点的卖家合同或卖家后台费率核对适用类目，再把百分比填入利润计算器。'],
    ['可以用含税售价直接乘佣金率吗？', '本计算器以不含 VAT 的售价为佣金基数，先用含税售价除以（1 + VAT 税率），再乘佣金率。'],
  ],
  fbe: [
    ['可以用罗马尼亚站的档位估算 BG 或 HU 吗？', 'BG 和 HU 请按对应站点合同或实际结算填写 EUR 或 HUF 的单件费用。'],
    ['头程费用填在哪里？', '在利润计算器的「单件头程」栏填写人民币金额，FBE 履约费填写站点当地币种。'],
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
  const isCalculator = type === 'profit';
  const content = isCalculator ? null : pageContent[type];
  const page = content ?? pageContent.commission;
  const title = isCalculator ? 'eMAG 三站利润计算器' : page.title;
  const description = isCalculator
    ? '在线试算 eMAG RO、BG、HU 三站利润和采购成本反推，输入当地售价与人民币采购、头程费用，无需安装插件。'
    : page.description;
  return <div className="tool-page">
    <header className="site-header tool-header">
      <a className="brand" href="/" aria-label="回到 eMAG 卖家工具箱首页">eMAG 卖家工具箱</a>
      <a className="button button-primary" href={installUrl}>安装插件 <ArrowUpRight size={17}/></a>
    </header>
    <main>
      {isCalculator ? <>
        <section className="tool-intro section-wrap">
          <a className="tool-back" href="/"> <ArrowLeft size={15}/> 返回首页</a>
          <h1>{title}</h1>
          <p>{description}</p>
        </section>
        <Calculator installUrl={installUrl} standalone/>
        <div className="section-wrap tool-article">
          <ToolQuestions type={type}/>
          <p className="tool-related"><a className="link" href="/tools/commission/">佣金与费率说明</a> · <a className="link" href="/tools/fbe-calculator/">FBE 费用指南</a></p>
        </div>
      </> : <article className="tool-article section-wrap">
        <a className="tool-back" href="/"> <ArrowLeft size={15}/> 返回首页</a>
        <p className="eyebrow">eMAG 卖家工具与资料</p>
        <h1>{page.title}</h1>
        <p className="tool-description">{page.description}</p>
        {page.sections.map(({ heading, paragraphs }) => <section key={heading}>
          <h2>{heading}</h2>
          {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </section>)}
        <ToolQuestions type={type}/>
        {type === 'gpsr' && <p className="tool-related"><a className="link" href="https://eur-lex.europa.eu/eli/reg/2023/988/oj">GPSR 欧盟法规 2023/988</a></p>}
        <a className="button button-primary" href={type === 'gpsr' ? installUrl : '/tools/profit-calculator/'}>
          {type === 'gpsr' ? '在插件中准备标签' : '打开三站利润计算器'} <ArrowUpRight size={17}/>
        </a>
      </article>}
    </main>
    <footer className="tool-footer"><a href="/privacy.html">隐私政策</a></footer>
  </div>;
}
