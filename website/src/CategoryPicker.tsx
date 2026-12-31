import { useState } from 'react';
import table from '../../plugin/src/config/commission-ro.json';
import { round2 } from '../../plugin/src/utils/profit';
import type { Change } from './fees';

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const categories = table.categories.map(entry => ({
  ...entry, keywords: normalize([entry.id, entry.name, ...entry.levels].join(' ')),
}));
const pageSize = 6;

export default function CategoryPicker({ change }: { change: Change }) {
  const [query, setQuery] = useState('');
  const [levels, setLevels] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const words = normalize(query).split(/\s+/);
  const filtered = categories.filter(item => levels.every((name, index) => item.levels[index] === name)
    && words.every(word => item.keywords.includes(word)));
  const exact = filtered.find(item => String(item.id) === query.trim());
  if (exact) filtered.unshift(...filtered.splice(filtered.indexOf(exact), 1));
  return <div className="category-picker">
    <input type="search" aria-label="搜索类目" placeholder="输入类目 ID 或名称，例如 25、Scannere" value={query}
      onChange={event => { setQuery(event.target.value); setPage(0); }}/>
    <div className="form-grid">
      {Array.from({ length: levels.length + 1 }, (_, index) => {
        const options = new Set(categories.filter(item => levels.slice(0, index).every((name, i) => item.levels[i] === name))
          .map(item => item.levels[index]).filter(Boolean));
        return options.size > 0 && <select key={index} aria-label={`第${index + 1}级类目`} value={levels[index] ?? ''}
          onChange={event => { setLevels([...levels.slice(0, index), event.target.value].filter(Boolean)); setPage(0); }}>
          <option value="">全部 {index + 1} 级类目</option>
          {[...options].sort().map(name => <option key={name}>{name}</option>)}
        </select>;
      })}
    </div>
    <p>RO · {table.effectiveDate} 生效 · 匹配 {filtered.length} / {categories.length} 个类目</p>
    {filtered.slice(page * pageSize, (page + 1) * pageSize).map(entry =>
      <button className="category-row" key={entry.id} onClick={() => {
        change({ category: entry.name + ' · ' + entry.id, commission: String(round2(entry.commission * 100)) });
      }}>
        <span>{entry.name} · {entry.id}<small>{entry.levels.join(' / ')}</small></span>
        <b>{round2(entry.commission * 100)}% 选用</b>
      </button>)}
    {filtered.length === 0 ? <p>没有匹配的类目，请更换关键词或手动填写合同费率。</p> :
      <div className="toolbar"><button disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        {page + 1} / {Math.ceil(filtered.length / pageSize)}
        <button disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>下一页</button></div>}
  </div>;
}
