import { ArrowUpRight, Calculator, Package, Percent, Tag, Warehouse, Gem } from 'lucide-react';
import { publicPages, type PublicPage } from './publicPages';

const tools = [
  ['profit', '三站利润计算器', Calculator], ['commission', '类目佣金查询', Percent],
  ['fbe', 'FBE 费用计算器', Package], ['storage', '仓储费用计算器', Warehouse],
  ['genius', 'Genius 费用计算器', Gem], ['label', 'GPSR 标签生成器', Tag],
] as const;

export function ToolLinks({ current }: { current?: PublicPage['id'] }) {
  return <div className={current ? 'tool-switch' : 'tool-links'}>
    {tools.map(([id, label, Icon]) => <a key={id} href={publicPages.find(page => page.id === id)!.path}
      aria-current={id === current ? 'page' : undefined}>
      {!current && <Icon size={21}/>}{label}{!current && <ArrowUpRight size={17}/>}
    </a>)}
  </div>;
}
