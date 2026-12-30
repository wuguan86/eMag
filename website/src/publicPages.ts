export const siteOrigin = 'https://emag.toutouapp.cn';

export const publicPages = [
  { id: 'home', path: '/', file: 'index.html', title: 'eMAG 卖家工具箱｜批量选品、1688 图搜、利润计算器与 GPSR 标签', description: 'eMAG 卖家工具箱，支持 RO、BG、HU 三站，在线试算利润并了解商品工具。' },
  { id: 'privacy', path: '/privacy.html', file: 'privacy.html', title: '隐私政策｜eMAG 卖家工具箱', description: 'eMAG 卖家工具箱隐私政策与数据处理说明。' },
  { id: 'profit', path: '/tools/profit-calculator/', file: 'tools/profit-calculator/index.html', title: 'eMAG 三站利润计算器｜RO、BG、HU 本地货币试算', description: '在线试算 eMAG RO、BG、HU 三站利润和采购成本反推，输入当地售价与人民币采购、头程费用，无需安装插件。' },
  { id: 'commission', path: '/tools/commission/', file: 'tools/commission/index.html', title: 'eMAG 类目佣金与费用试算｜适用范围与手动输入', description: '了解 eMAG RO、BG、HU 佣金试算口径和费率适用范围，按照合同输入类目佣金并查看人民币利润。' },
  { id: 'fbe', path: '/tools/fbe-calculator/', file: 'tools/fbe-calculator/index.html', title: 'eMAG FBE 履约费试算指南｜费用条件与站点边界', description: '了解 eMAG FBE 费用计算条件与站点费率限制，核对尺寸、重量和合同费用后完成当地货币利润试算。' },
  { id: 'gpsr', path: '/guides/gpsr/', file: 'guides/gpsr/index.html', title: 'GPSR 标签准备指南｜商品追溯与经营者信息', description: '整理 GPSR 商品安全、经营者资料和标签准备要点，区分 CE、EPR、WEEE 的适用范围并核对销售市场法规。' },
] as const;

export type PublicPage = (typeof publicPages)[number];

export function pageForPath(pathname: string): PublicPage {
  const normalized = pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  return publicPages.find((page) => page.path.replace(/\/$/, '') === normalized) ?? publicPages[0];
}
