import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProfitCalculator } from '../src/components/ProfitCalculator';
import { flushStorage } from '../src/storage/localStore';
import type { ProductSnapshot } from '../src/types';

const product: ProductSnapshot = {
  productId: 'RESETTEST', url: 'https://www.emag.ro/test/pd/RESETTEST/', title: '测试商品',
  imageUrl: null, priceRon: 399.99, sellerName: null, isEmagSeller: false,
  otherOfferCount: null, brandName: null, breadcrumbs: null, lowestOtherOfferRon: null,
  sources: {}, missingFields: [], capturedAt: 0,
};

afterEach(cleanup);

function input(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function commitNumber(label: string, value: string) {
  const field = input(label);
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

function moduleSection(title: string) {
  return screen.getByRole('heading', { name: title }).closest('details')!;
}

it('仓库和平台费用默认收起，展开模块可点击标题收起并显示当前摘要', () => {
  const { unmount } = render(<ProfitCalculator product={product}/>);
  commitNumber('采购成本', '200');
  const base = moduleSection('基础定价与成本');
  const shipping = moduleSection('模块 ① 头程费用');
  const fulfillment = moduleSection('模块 ② 尾程费用');
  const storage = moduleSection('模块 ③ 仓库管理');
  const platform = moduleSection('模块 ④ 平台相关费用');
  expect([base.open, shipping.open, fulfillment.open, moduleSection('目标利润采购价反推').open]).toEqual([true, true, true, true]);
  expect([storage.open, platform.open]).toEqual([false, false]);
  expect(storage.querySelector('summary')?.textContent).toContain('30天 · 0.00 RON');
  expect(platform.querySelector('summary')?.textContent).toContain('佣金16% · Genius 8');

  fireEvent.click(base.querySelector('summary')!);
  expect(base.open).toBe(false);
  expect(base.querySelector('summary')?.textContent).toContain('399.99 RON / 成本 ¥200');
  unmount();
  render(<ProfitCalculator product={product}/>);
  expect(moduleSection('基础定价与成本').open).toBe(false);
});

it('重置清空头程金额、FBE 履约费和包装尺寸，重新打开面板也不会恢复旧值', async () => {
  const { unmount } = render(<ProfitCalculator product={product}/>);
  commitNumber('包干总运费', '36');
  commitNumber('商品个数', '3');
  commitNumber('单件重量', '2');
  commitNumber('长', '20');
  commitNumber('宽', '40');
  commitNumber('高', '12');
  commitNumber('FBE 履约费', '16.8');
  await flushStorage();
  commitNumber('包干总运费', '-1');
  fireEvent.click(moduleSection('模块 ② 尾程费用').querySelector('summary')!);

  fireEvent.click(screen.getByRole('button', { name: '重置当前商品' }));
  await flushStorage();
  expect(input('包干总运费').value).toBe('');
  expect(input('包干总运费').getAttribute('aria-invalid')).toBe('false');
  expect(input('商品个数').value).toBe('1');
  expect(input('FBE 履约费').value).toBe('');
  for (const dimension of ['长', '宽', '高']) expect(input(dimension).value).toBe('');

  unmount();
  render(<ProfitCalculator product={product}/>);
  for (const label of ['包干总运费', 'FBE 履约费', '单件重量', '长', '宽', '高']) expect(input(label).value).toBe('');
  expect(moduleSection('模块 ② 尾程费用').open).toBe(false);
});
