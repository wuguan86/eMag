export type OfferAttribute = [string, string];

// 此函数会被 Chrome 序列化到商品页执行，解析所需的运行时代码必须全部定义在函数内部。
export function read1688Offer(): { title: string; attributes: OfferAttribute[]; skus: string[] } {
  const title = document.title.trim().match(/^(.+)\s+-\s+阿里巴巴$/)?.[1].trim() ?? '';
  const attributes: OfferAttribute[] = [];
  const seen = new Set<string>();
  const text = (node?: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const add = (label: string, value: string) => {
    const key = label.replace(/\s+/g, '').replace(/[：:]$/, '');
    const normalizedValue = value.trim();
    if (!key || !normalizedValue || key.length > 40 || normalizedValue.length > 500) return;
    const pairKey = `${key}\u0000${normalizedValue}`;
    if (seen.has(pairKey)) return;
    seen.add(pairKey);
    attributes.push([label.trim().replace(/[：:]$/, ''), normalizedValue]);
  };

  const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]'));
  const attributeHeading = headings.find((heading) => /^(?:商品属性|产品属性|规格参数|商品参数)$/.test(text(heading)));
  if (attributeHeading) {
    const packageHeading = headings.find((heading) => {
      return /^(?:包装信息|包装参数|商品包装)$/.test(text(heading))
        && Boolean(attributeHeading.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    const range = document.createRange();
    range.setStartAfter(attributeHeading);
    if (packageHeading) range.setEndBefore(packageHeading);
    else {
      const scope = attributeHeading.closest('section, article') ?? attributeHeading.parentElement?.parentElement ?? document.body;
      range.setEnd(scope, scope.childNodes.length);
    }
    const content = range.cloneContents();

    for (const row of content.querySelectorAll('tr')) {
      const cells = Array.from(row.querySelectorAll(':scope > th, :scope > td'));
      for (let index = 0; index + 1 < cells.length; index += 2) add(text(cells[index]), text(cells[index + 1]));
    }
    for (const label of content.querySelectorAll('dt')) {
      if (label.nextElementSibling?.matches('dd')) add(text(label), text(label.nextElementSibling));
    }

    // 新版灰底属性卡片只依赖相邻的两个子节点，不依赖站点生成的混淆类名。
    for (const card of content.querySelectorAll('*')) {
      if (card.closest('table')) continue;
      const children = Array.from(card.children);
      if (children.length !== 2 || children.every((child) => child.children.length >= 2)) continue;
      add(text(children[0]), text(children[1]));
    }
  }

  const jsonValues = (source: string): unknown[] => {
    const values: unknown[] = [];
    for (let start = 0; start < source.length; start += 1) {
      if (source[start] !== '{' && source[start] !== '[') continue;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let end = start; end < source.length; end += 1) {
        const character = source[end];
        if (inString) {
          if (escaped) escaped = false;
          else if (character === '\\') escaped = true;
          else if (character === '"') inString = false;
          continue;
        }
        if (character === '"') inString = true;
        else if (character === '{' || character === '[') depth += 1;
        else if (character === '}' || character === ']') {
          depth -= 1;
          if (depth === 0) {
            try { values.push(JSON.parse(source.slice(start, end + 1))); } catch { /* 页面脚本片段可能不是 JSON。 */ }
            start = end;
            break;
          }
        }
      }
    }
    return values;
  };
  const collectJsonAttributes = (root: unknown) => {
    const visit = (value: unknown, insideOfferDetail: boolean, attributeArray: boolean) => {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (Array.isArray(item) && item.length >= 2 && attributeArray && typeof item[0] === 'string' && typeof item[1] === 'string') {
            add(item[0], item[1]);
          } else visit(item, insideOfferDetail, attributeArray);
        }
        return;
      }
      if (!value || typeof value !== 'object') return;

      const record = value as Record<string, unknown>;
      const label = record.attributeName ?? record.attrName ?? record.name ?? record.label ?? record.key;
      const attributeValue = record.attributeValue ?? record.attrValue ?? record.value ?? record.val;
      if (insideOfferDetail && typeof label === 'string' && typeof attributeValue === 'string') add(label, attributeValue);

      for (const [key, child] of Object.entries(record)) {
        const normalizedKey = key.toLowerCase();
        const isOfferDetail = insideOfferDetail || normalizedKey === 'offerdetail' || normalizedKey === 'offerdetailinfo';
        const isAttributeArray = attributeArray || /attr|attribute|property|properties|specification|specs/.test(normalizedKey);
        if (isOfferDetail || isAttributeArray) visit(child, isOfferDetail, isAttributeArray);
      }
    };
    visit(root, false, false);
  };

  for (const script of document.querySelectorAll('script')) {
    for (const value of jsonValues(script.textContent ?? '')) collectJsonAttributes(value);
  }
  const skuGroups: { label: string; values: string[]; selectedValues: string[] }[] = [];
  const cleanOption = (value: string) => value.replace(/¥\s*[\d,.]+|￥\s*[\d,.]+/g, '')
    .replace(/库存\s*[\d,.]+\s*(?:件|个|双|套)?/g, '').replace(/(?:加入购物车|立即购买|已选|价格|数量)/g, '')
    .replace(/\s+/g, ' ').trim();
  const skuRoot = document.querySelector('#skuSelection');
  for (const feature of skuRoot?.querySelectorAll('.feature-item') ?? []) {
    const label = text(feature.querySelector('.feature-item-label')).replace(/[：:]$/, '').trim();
    if (!label) continue;
    const buttons = Array.from(feature.querySelectorAll('button.sku-filter-button, .sku-filter-button[role="button"]'));
    const expandedItems = Array.from(feature.querySelectorAll('.expand-view-item'));
    const fallbackItems = Array.from(feature.querySelectorAll('[class*="sku-item"], [class*="skuItem"], [data-sku]'));
    const options = buttons.length ? buttons : expandedItems.length ? expandedItems : fallbackItems;
    const optionValues = options.map((option) => ({ option, value: cleanOption(
      text(option.querySelector('.label-name')) || option.getAttribute('data-sku') || option.getAttribute('title')
        || option.getAttribute('aria-label') || text(option),
    ) })).filter(({ value }) => value && value.length <= 80 && !/^(?:选择|库存|价格|数量|规格|确定|取消)$/i.test(value));
    const values = [...new Set(optionValues.map(({ value }) => value))];
    const selectedValues = [...new Set(optionValues.filter(({ option }) => {
      const input = option.querySelector('input[type="radio"], input[type="checkbox"]');
      const selectedDescendant = option.querySelector('[aria-pressed="true"], [aria-selected="true"], [data-selected="true"], .selected, .active, .checked, .current');
      return option.getAttribute('aria-pressed') === 'true' || option.getAttribute('aria-selected') === 'true'
        || option.getAttribute('data-selected') === 'true' || input instanceof HTMLInputElement && input.checked
        || Boolean(selectedDescendant) || /selected|active|checked|current/i.test(String(option.className));
    }).map(({ value }) => value))];
    if (values.length) skuGroups.push({ label, values, selectedValues });
  }
  const skus: string[] = [];
  const skuSeen = new Set<string>();
  const addSku = (value: string) => {
    const normalized = value.replace(/\s+/g, ' ').trim();
    if (normalized && normalized.length <= 120 && !skuSeen.has(normalized)) {
      skuSeen.add(normalized);
      skus.push(normalized);
    }
  };
  const skuSelector = '#skuSelection [class~="sku-item"], #skuSelection [class*="skuItem"], #skuSelection [data-sku]';
  if (skuGroups.length) {
    const uniqueGroups = skuGroups.filter((group, index, groups) => groups.findIndex((candidate) =>
      candidate.label === group.label && candidate.values.join('\u0000') === group.values.join('\u0000')) === index);
    const combinations = uniqueGroups.reduce<string[]>((rows, group, index) => {
      const values = index === 0 ? group.selectedValues.length ? group.selectedValues : group.values.slice(0, 1) : group.values;
      return rows.length ? rows.flatMap((row) => values.map((value) => `${row} / ${value}`)).slice(0, 300) : values.slice(0, 300);
    }, []);
    combinations.forEach(addSku);
  } else {
    const nestedSkuSelector = '[class~="sku-item"], [class*="skuItem"], [data-sku]';
    for (const element of document.querySelectorAll(skuSelector)) {
      // 只取 SKU 项本身，跳过嵌套容器，避免把整组规格和价格拼成一条垃圾规格。
      if (element.querySelector(nestedSkuSelector)) continue;
      const value = element.getAttribute('data-sku')?.trim()
        || element.getAttribute('title')?.trim()
        || Array.from(element.children).map(text).filter(Boolean).join(' ')
        || text(element);
      if (value && value.length <= 120 && !/^(?:选择|库存|价格|数量|规格)$/i.test(value)) addSku(value);
    }
  }
  return { title, attributes, skus };
}
