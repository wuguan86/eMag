import { normalizeReference } from '../utils/productMetadata';

// 常见类目的试算参考值，不代表卖家合同费率；维护关键字时优先补充具体子类目。
export const commissionRules = [
  { category: '游戏主机', rate: 0.07, keywords: ['console gaming', 'console jocuri', 'game consoles', '游戏主机'] },
  { category: '3C 配件', rate: 0.18, keywords: ['accesorii telefoane', 'accesorii gsm', 'accesorii laptop', 'huse si folii', 'huse telefoane', 'folii protectie', 'incarcatoare', 'power bank', 'phone accessories', 'telefon tartozek', 'аксесоари за телефони', '3c 配件'] },
  { category: '大家电', rate: 0.10, keywords: ['electrocasnice mari', 'frigidere', 'combine frigorifice', 'congelatoare', 'masini de spalat', 'uscatoare de rufe', 'hote', 'plite', 'cuptoare incorporabile', 'large appliances', 'haztartasi nagyg', 'големи електроуреди', '大家电'] },
  { category: '小家电', rate: 0.13, keywords: ['electrocasnice mici', 'espressoare', 'cafetiere', 'aparate de cafea', 'aspiratoare', 'fryere', 'friteuze', 'roboti de bucatarie', 'mixere', 'small appliances', 'haztartasi kisg', 'малки електроуреди', '小家电'] },
  { category: '家电', rate: 0.12, keywords: ['electrocasnice', 'home appliances', 'haztartasi gepek', 'електроуреди', '家电'] },
  { category: '宠物用品', rate: 0.16, keywords: ['pet shop', 'petshop', 'animale de companie', 'hrana caini', 'hrana pisici', 'litiera', 'pet supplies', 'kisallat', 'домашни любимци', '宠物'] },
  { category: '户外运动装备', rate: 0.15, keywords: ['camping', 'corturi', 'drumetie', 'echipamente sportive', 'sport si activitati in aer liber', 'outdoor equipment', 'туризъм', '户外装备'] },
  { category: '珠宝饰品', rate: 0.25, keywords: ['bijuterii', 'jewelry', 'ekszer', 'бижута', '珠宝'] },
  { category: '手机', rate: 0.10, keywords: ['telefoane mobile', 'smartphone', 'mobile phones', '手机'] },
  { category: '电子数码', rate: 0.12, keywords: ['electronice', 'electronics', 'laptop', 'tablete', 'calculatoare', 'televizoare', '数码'] },
  { category: '时尚鞋服', rate: 0.17, keywords: ['fashion', 'incaltaminte', 'ghete', 'pantofi', 'imbracaminte', 'hanorace', 'textile', '鞋服'] },
  { category: '家居园艺', rate: 0.14, keywords: ['casa', 'gradina', 'mobilier', 'decoratiuni', 'lenjerii de pat', 'saltele', 'vesela', 'home', 'garden', 'otthon', 'дом и градина', 'мебели', '家居', '园艺'] },
  { category: '美妆个护', rate: 0.16, keywords: ['frumusete', 'ingrijire', 'cosmetice', 'parfumuri', 'machiaj', 'beauty', 'szepsegapolas', 'красота', 'козметика', '美妆', '个护'] },
] as const;

export function matchCommission(breadcrumbs: readonly string[] | null) {
  for (const segment of [...(breadcrumbs ?? [])].reverse()) {
    const normalized = normalizeReference(segment);
    const rule = commissionRules.find((entry) => entry.keywords.some((keyword) => normalized.includes(keyword)));
    if (rule) return { rate: rule.rate, category: rule.category };
  }
  return { rate: 0.16, category: null };
}

export const marketVatRates = { RO: 0.21, HU: 0.27, BG: 0.20 } as const;
