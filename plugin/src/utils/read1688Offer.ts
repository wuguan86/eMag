// 此函数由 chrome.scripting 序列化后在商品标签页执行，依赖只能定义在函数内部。
export function read1688Offer(): { title: string; attributes: [string, string][] } {
  // 商品页的首个 h1 可能是店铺名，优先使用带站点后缀的页面标题。
  const title = document.title.trim().match(/^(.+)\s+-\s+阿里巴巴$/)?.[1].trim() ?? '';
  const attributes: [string, string][] = [];
  const text = (node?: Element | null) => node?.textContent?.trim() ?? '';
  const add = (label: string, value: string) => {
    if (label && value) attributes.push([label, value]);
  };

  const roots = new Set(document.querySelectorAll([
    '#productAttributes', '#product-attributes', '#product-attribute', '#offer-attr', '[data-module="productAttributes"]',
    '.module-od-product-attributes', '.od-pc-attribute-container', '.offer-attr-list', '.offer-detail-attributes', '.attributes-table', '.attributes-list',
  ].join(',')));
  // 部分页面只有中文区块标题。沿标题向上找到最近的属性容器，避免扫入推荐商品。
  for (const heading of document.querySelectorAll('h2,h3,h4,[role="heading"],.module-title,.block-title,.attributes-title,.ant-descriptions-title')) {
    if (!/^(?:商品属性|产品属性|规格参数|商品参数)$/.test(text(heading))) continue;
    const section = heading.closest('section,article,[data-module]');
    if (section) roots.add(section);
    else if (heading.parentElement && heading.parentElement !== document.body) roots.add(heading.parentElement);
    else if (heading.nextElementSibling) roots.add(heading.nextElementSibling);
  }

  const nameSelector = '[data-attr-name],.attribute-name,.attribute-label,.attributes-name,.offer-attr-name,.offer-attr-item-name,.od-pc-attribute-item-label,[class*="attribute-label"],[class*="attribute-name"],.name,.label';
  const valueSelector = '[data-attr-value],.attribute-value,.attributes-value,.offer-attr-value,.offer-attr-item-value,.od-pc-attribute-item-value,[class*="attribute-value"],.value';
  for (const root of roots) {
    for (const row of root.matches('tr') ? [root as HTMLTableRowElement] : root.querySelectorAll('tr')) {
      const cells = Array.from(row.cells);
      for (let i = 0; i + 1 < cells.length; i += 2) add(text(cells[i]), text(cells[i + 1]));
    }
    for (const label of root.querySelectorAll('dt')) {
      if (label.nextElementSibling?.matches('dd')) add(text(label), text(label.nextElementSibling));
    }
    for (const label of root.querySelectorAll(nameSelector)) {
      const value = label.nextElementSibling?.matches(valueSelector) ? label.nextElementSibling : label.parentElement?.querySelector(valueSelector);
      add(label.getAttribute('data-attr-name') || text(label), label.getAttribute('data-attr-value') || value?.getAttribute('data-attr-value') || text(value));
    }
    for (const item of root.querySelectorAll('li, [class*="attribute-item"], [class*="attributes-item"]')) {
      const pair = text(item).match(/^([^:：\n]{1,30})\s*[:：]\s*(.+)$/s);
      if (pair) add(pair[1], pair[2]);
      else if (item.children.length === 2) add(text(item.children[0]), text(item.children[1]));
    }
  }
  return { title, attributes };
}
