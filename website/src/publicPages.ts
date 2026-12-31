export const siteOrigin = 'https://emag.toutouapp.cn';

export const publicPages = [
  { id: 'home', path: '/', file: 'index.html', title: 'eMAG 卖家工具箱｜批量选品、1688 图搜、利润计算器与 GPSR 标签', description: 'eMAG 卖家工具箱，支持 RO、BG、HU 三站，在线试算利润并了解商品工具。' },
  { id: 'privacy', path: '/privacy.html', file: 'privacy.html', title: '隐私政策｜eMAG 卖家工具箱', description: 'eMAG 卖家工具箱隐私政策与数据处理说明。' },
  { id: 'profit', path: '/tools/profit-calculator/', file: 'tools/profit-calculator/index.html', title: 'eMAG 三站利润计算器｜RO、BG、HU 本地货币试算', description: '在线试算 eMAG RO、BG、HU 三站利润和采购成本反推，输入当地售价与人民币采购、头程费用，无需安装插件。' },
  { id: 'commission', path: '/tools/commission/', file: 'tools/commission/index.html', title: 'eMAG 类目佣金查询｜类目 ID、名称与合同费率试算', description: '按名称、类目 ID 或层级查询 RO 参考费率。BG、HU 请按合同手动填写。' },
  { id: 'fbe', path: '/tools/fbe-calculator/', file: 'tools/fbe-calculator/index.html', title: 'eMAG FBE 费用计算器｜包装尺寸与重量档位', description: '输入包装尺寸和重量，查询 RO 订单处理费、移除费和销毁费。BG、HU 请按合同填写。' },
  { id: 'gpsr', path: '/guides/gpsr/', file: 'guides/gpsr/index.html', title: 'GPSR 标签准备指南｜商品追溯与经营者信息', description: '整理 GPSR 商品安全、经营者资料和标签准备要点，区分 CE、EPR、WEEE 的适用范围并核对销售市场法规。' },
  { id: 'storage', path: '/tools/storage-calculator/', file: 'tools/storage-calculator/index.html', title: 'eMAG 仓储费用计算器｜单件与整批库存成本', description: '按包装体积、库龄和计费月份估算罗马尼亚站仓储费用，对比不同库存周期。' },
  { id: 'genius', path: '/tools/genius-calculator/', file: 'tools/genius-calculator/index.html', title: 'eMAG Genius 费用计算器｜售价分档与费用对比', description: '查询 RO 站 Genius 参考费，比较开启与关闭费用的差异，查看下一档价格。' },
  { id: 'label', path: '/tools/gpsr-label/', file: 'tools/gpsr-label/index.html', title: 'GPSR 标签生成器｜三语编辑与 PDF、PNG 导出', description: '填写三语品名、追溯码、制造商与欧代信息，本地预览并导出热敏标签。' },
] as const;

export type PublicPage = (typeof publicPages)[number];

export function pageForPath(pathname: string): PublicPage {
  const normalized = pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  return publicPages.find((page) => page.path.replace(/\/$/, '') === normalized) ?? publicPages[0];
}
