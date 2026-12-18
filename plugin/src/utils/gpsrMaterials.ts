export const materialOptions = [
  { id: 'acrylic', label: '腈纶', en: 'Acrylic fiber', ro: 'Fibră acrilică', bg: 'Акрилни влакна', hu: 'Akrilszál', aliases: ['晴纶', '聚丙烯腈纤维'] },
  { id: 'cotton', label: '棉', en: 'Cotton', ro: 'Bumbac', bg: 'Памук', hu: 'Pamut', aliases: ['纯棉', '全棉', '棉花', '棉布', '棉质', '棉纤维'] },
  { id: 'polyester', label: '聚酯纤维', en: 'Polyester', ro: 'Poliester', bg: 'Полиестер', hu: 'Poliészter', aliases: ['涤纶', '涤', '聚酯', '涤纶纤维'] },
  { id: 'wool', label: '羊毛', en: 'Wool', ro: 'Lână', bg: 'Вълна', hu: 'Gyapjú', aliases: ['绵羊毛', '纯羊毛'] },
  { id: 'nylon', label: '锦纶', en: 'Nylon', ro: 'Nailon', bg: 'Найлон', hu: 'Nejlon', aliases: ['尼龙', '聚酰胺纤维', 'polyamide'] },
  { id: 'elastane', label: '氨纶', en: 'Elastane', ro: 'Elastan', bg: 'Еластан', hu: 'Elasztán', aliases: ['莱卡', 'spandex'] },
  { id: 'blended', label: '混纺', en: 'Blended fibers', ro: 'Amestec de fibre', bg: 'Смесени влакна', hu: 'Kevert szálak', aliases: ['混纺面料', '棉混纺', '涤棉', '棉涤', '涤棉混纺', '棉涤混纺', 'blend', 'blended fabric'] },
  { id: 'textile', label: '织物', en: 'Textile', ro: 'Textil', bg: 'Текстил', hu: 'Textil', aliases: ['布料', '布艺', '纺织品', '布', 'fabric'] },
  { id: 'plastic', label: '塑料', en: 'Plastic', ro: 'Plastic', bg: 'Пластмаса', hu: 'Műanyag', aliases: ['塑胶'] },
  { id: 'pp', label: '聚丙烯（PP）', en: 'Polypropylene (PP)', ro: 'Polipropilenă (PP)', bg: 'Полипропилен (PP)', hu: 'Polipropilén (PP)', aliases: ['聚丙烯', 'pp', 'polypropylene'] },
  { id: 'abs', label: 'ABS 塑料', en: 'ABS plastic', ro: 'Plastic ABS', bg: 'ABS пластмаса', hu: 'ABS műanyag', aliases: ['abs', '丙烯腈丁二烯苯乙烯'] },
  { id: 'pvc', label: '聚氯乙烯（PVC）', en: 'Polyvinyl chloride (PVC)', ro: 'Policlorură de vinil (PVC)', bg: 'Поливинилхлорид (PVC)', hu: 'Polivinil-klorid (PVC)', aliases: ['聚氯乙烯', 'pvc', 'polyvinyl chloride'] },
  { id: 'silicone', label: '硅胶', en: 'Silicone', ro: 'Silicon', bg: 'Силикон', hu: 'Szilikon', aliases: ['矽胶', '硅橡胶', 'silicone rubber'] },
  { id: 'metal', label: '金属', en: 'Metal', ro: 'Metal', bg: 'Метал', hu: 'Fém', aliases: [] },
  { id: 'stainlessSteel', label: '不锈钢', en: 'Stainless steel', ro: 'Oțel inoxidabil', bg: 'Неръждаема стомана', hu: 'Rozsdamentes acél', aliases: ['不銹鋼'] },
  { id: 'aluminumAlloy', label: '铝合金', en: 'Aluminium alloy', ro: 'Aliaj de aluminiu', bg: 'Алуминиева сплав', hu: 'Alumíniumötvözet', aliases: ['aluminum alloy'] },
  { id: 'iron', label: '铁', en: 'Iron', ro: 'Fier', bg: 'Желязо', hu: 'Vas', aliases: ['生铁', '铸铁', '铁制', '铁质', 'cast iron'] },
  { id: 'wood', label: '木质', en: 'Wood', ro: 'Lemn', bg: 'Дърво', hu: 'Fa', aliases: ['木', '实木', '木制', '木材', 'solid wood', 'wooden'] },
  { id: 'bamboo', label: '竹制', en: 'Bamboo', ro: 'Bambus', bg: 'Бамбук', hu: 'Bambusz', aliases: ['竹', '竹木', '竹质', '竹材'] },
  { id: 'glass', label: '玻璃', en: 'Glass', ro: 'Sticlă', bg: 'Стъкло', hu: 'Üveg', aliases: ['玻璃制', '玻璃材质'] },
  { id: 'ceramic', label: '陶瓷', en: 'Ceramic', ro: 'Ceramică', bg: 'Керамика', hu: 'Kerámia', aliases: ['瓷', '瓷器', '瓷质', 'ceramics', 'porcelain'] },
  { id: 'leather', label: '皮革', en: 'Leather', ro: 'Piele', bg: 'Кожа', hu: 'Bőr', aliases: ['真皮', '牛皮', '羊皮', '天然皮革', 'genuine leather'] },
  { id: 'polyurethane', label: '聚氨酯（PU）', en: 'Polyurethane (PU)', ro: 'Poliuretan (PU)', bg: 'Полиуретан (PU)', hu: 'Poliuretán (PU)', aliases: ['聚氨酯', 'pu', 'pu皮', 'pu皮革', '仿皮', 'pu leather', 'polyurethane'] },
] as const;

type MaterialId = typeof materialOptions[number]['id'];

const materialFields = [
  /^(?:(?:产品|商品|主体|主要|外壳|本体)?材质|(?:主要)?材料|主材)$/,
  /^(?:面料(?:名称|材质|成分(?:含量)?)?|主面料(?:成分(?:含量)?)?|成分及含量|成分)$/,
  /^(?:主要原料|原材料|原料|材质说明)$/,
];

function normalize(value: string) {
  return value.normalize('NFKC').trim().toLowerCase();
}

const aliases = materialOptions.flatMap(({ id, label, en, aliases }) =>
  [label, en, ...aliases].map((value) => ({ id, value: normalize(value) })));
const exactMaterials = new Map(aliases.map(({ id, value }) => [value, id]));
const detailedAliases = aliases.filter(({ value }) => value.length > 1).sort((a, b) => b.value.length - a.value.length);
const genericMaterials = new Set<MaterialId>(['plastic', 'metal', 'textile']);
const fibers = new Set<MaterialId>(['acrylic', 'cotton', 'polyester', 'wool', 'nylon', 'elastane']);

function matchMaterialValue(raw: string): MaterialId | undefined {
  const value = normalize(raw).replace(/\s+/g, ' ');
  const exact = exactMaterials.get(value);
  if (exact) return exact;
  // 先识别完整别名，再识别带比例、牌号或通用说明的材质。英文缩写按单词边界匹配。
  const parts = value.split(/\s*(?:[+/、,;和与]|\d+(?:\.\d+)?\s*%)\s*/).filter(Boolean);
  const matches = new Set<MaterialId>();
  for (const part of parts) {
    const direct = exactMaterials.get(part);
    if (direct && !genericMaterials.has(direct)) {
      matches.add(direct);
      continue;
    }
    const match = detailedAliases.find(({ id, value: alias }) => {
      if (genericMaterials.has(id)) return false;
      if (/^[a-z]+(?: [a-z]+)*$/.test(alias)) return new RegExp(`\\b${alias}\\b`).test(part);
      return part.includes(alias);
    });
    if (match) matches.add(match.id);
  }
  // 同一属性明确列出多种纤维时标为混纺；不同类复合材料交给用户确认。
  if (matches.size > 1) return [...matches].every((id) => fibers.has(id) || id === 'blended') ? 'blended' : undefined;
  if (matches.size === 1) return matches.values().next().value;
  return detailedAliases.find(({ id, value: alias }) => genericMaterials.has(id) && value.includes(alias))?.id;
}

export function match1688Material(attributes: readonly (readonly [string, string])[]): MaterialId | '' {
  let fallback: MaterialId | '' = '';
  for (const field of materialFields) {
    for (const [label, value] of attributes) {
      if (!field.test(normalize(label).replace(/[\s:：]/g, ''))) continue;
      const material = matchMaterialValue(value);
      if (!material) continue;
      if (!genericMaterials.has(material)) return material;
      fallback ||= material;
    }
  }
  return fallback;
}
