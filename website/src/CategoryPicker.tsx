import { useRef, useState } from 'react';
import table from '../../plugin/src/config/commission-ro.json';
import { round2 } from '../../plugin/src/utils/profit';
import translations from './categoryNames.json';
import type { Change } from './fees';

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const roots: Record<string, string> = translations.roots;
const names: Record<number, { zh: string; en: string }> = translations.names;
// 按编号关联 Excel 中英文名，沿用插件的罗马尼亚语名称、层级和费率。
const categories = table.categories.map(entry => {
  const { zh, en } = names[entry.id];
  const keywords = normalize([zh, en, entry.name].join(' '));
  const path = normalize([roots[entry.levels[0]], ...entry.levels].join(' '));
  // 部分类目的末级与罗马尼亚语名称不同，仅在展示时去掉重复名称。
  const levels = entry.levels;
  const displayPath = (normalize(levels.at(-1) ?? '') === normalize(entry.name) ? levels.slice(0, -1) : levels).join(' / ');
  return { ...entry, zh, en, keywords, path, displayPath, category: zh + ' · #' + entry.id };
});
const pageSize = 8;

export default function CategoryPicker({ change, selected }: { change: Change; selected: string }) {
  const [query, setQuery] = useState('');
  const [levels, setLevels] = useState<string[]>([]);
  const [sort, setSort] = useState('default');
  const [page, setPage] = useState(0);
  const picker = useRef<HTMLDivElement>(null);
  const search = normalize(query).replace(/^#(?=\d+$)/, '');
  const words = search.split(/\s+/);
  const filtered = categories.filter(item => levels.every((name, index) => item.levels[index] === name)
    && words.every(word => item.keywords.includes(word) || item.path.includes(word) || String(item.id).includes(word)));
  if (sort !== 'default') {
    filtered.sort((a, b) => sort === 'asc' ? a.commission - b.commission : b.commission - a.commission);
  } else if (search) {
    const rank = (item: typeof categories[number]) => String(item.id) === search ? 0
      : words.every(word => item.keywords.includes(word)) ? 1 : 2;
    filtered.sort((a, b) => rank(a) - rank(b));
  }
  const pageCount = Math.ceil(filtered.length / pageSize);
  function goToPage(next: number) {
    setPage(next);
    picker.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  return <div className="category-picker" ref={picker}>
    <div className="block-title"><h2>类目佣金</h2><strong>RO · {table.effectiveDate} 生效</strong></div>
    <input type="search" aria-label="搜索类目" placeholder="输入商品类目（支持中/英/罗），例如 显示器、Monitors" value={query}
      onChange={event => { setQuery(event.target.value); setPage(0); }}/>
    <div className="form-grid">
      {Array.from({ length: levels.length + 1 }, (_, index) => {
        const options = new Set(categories.filter(item => levels.slice(0, index).every((name, i) => item.levels[i] === name))
          .map(item => item.levels[index]).filter(Boolean));
        return options.size > 0 && <select key={index} aria-label={`第${index + 1}级类目`} value={levels[index] ?? ''}
          onChange={event => { setLevels([...levels.slice(0, index), event.target.value].filter(Boolean)); setPage(0); }}>
          <option value="">全部 {index + 1} 级类目</option>
          {[...options].sort().map(name => <option key={name} value={name}>{index === 0 && roots[name] ? roots[name] + ' / ' + name : name}</option>)}
        </select>;
      })}
      <select aria-label="佣金率排序" value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}>
        <option value="default">默认排序</option>
        <option value="asc">佣金率从低到高</option>
        <option value="desc">佣金率从高到低</option>
      </select>
    </div>
    <p role="status">匹配 {filtered.length} / {categories.length} 个类目</p>
    {filtered.slice(page * pageSize, (page + 1) * pageSize).map(entry => {
      const active = selected === entry.category;
      const rate = round2(entry.commission * 100);
      return <button className="category-row" key={entry.id} aria-pressed={active}
        onClick={() => change({ category: entry.category, commission: String(rate) })}>
        <span><strong>{entry.zh}</strong>
          <small>{entry.en} / {entry.name}</small>
          <small>{entry.displayPath} <span className="category-id">#{entry.id}</span></small>
        </span>
        <b>{rate}%</b><span className="category-action">{active ? '已选用' : '选用'}</span>
      </button>;
    })}
    {pageCount === 0 && <p>没有匹配的类目，请更换关键词或手动填写平台佣金率。</p>}
    {pageCount > 1 &&
      <div className="toolbar"><button disabled={!page} onClick={() => goToPage(page - 1)}>上一页</button>
        {page + 1} / {pageCount}
        <button disabled={page + 1 >= pageCount} onClick={() => goToPage(page + 1)}>下一页</button></div>}
  </div>;
}
