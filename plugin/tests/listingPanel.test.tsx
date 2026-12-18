import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListingPanel } from '../src/content/listing/ListingPanel';
import type { ListingProduct } from '../src/content/listing/listingProduct';

const item: ListingProduct = {
  id: 'A1', title: 'Espressor', url: null, imageUrl: null, brand: null, price: null, originalPrice: null,
  discount: null, rating: null, reviewCount: null, isPromoted: true, isGenius: true, seller: null, isEmagSeller: null,
};
const launcher = () => screen.getByRole('button', { name: /批量透视/ });
const table = () => within(screen.getByRole('table', { name: '本页商品透视' }));
afterEach(cleanup);

describe('批量选品抽屉', () => {
  it('展开和最大化时隐藏入口，最小化、关闭或 Escape 后恢复入口及焦点', () => {
    const { container } = render(<ListingPanel products={[item]} refresh={vi.fn()}/>);
    expect(container.querySelector('svg.lucide-box')).not.toBeNull();
    expect(container.querySelector('svg.lucide-chevron-left')).not.toBeNull();
    fireEvent.click(launcher());
    expect(screen.queryByRole('button', { name: /批量透视/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '最大化' }));
    expect(screen.queryByRole('button', { name: /批量透视/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '最小化' }));
    expect(document.activeElement).toBe(launcher());
    fireEvent.click(launcher());
    expect(screen.getByRole('button', { name: '恢复窗口' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '关闭面板' }));
    fireEvent.click(launcher());
    expect(screen.getByRole('button', { name: '最大化' })).toBeDefined();
    fireEvent.keyDown(screen.getByRole('region', { name: '批量选品数据透视' }), { key: 'Escape' });
    expect(document.activeElement).toBe(launcher());
  });

  it('隐藏整页皆为空的卖家列，显示广告和 Genius，并能筛掉广告行', () => {
    render(<ListingPanel products={[item]} refresh={vi.fn()}/>);
    fireEvent.click(launcher());
    expect(table().queryByRole('columnheader', { name: '卖家' })).toBeNull();
    expect(screen.getByText('Top 1 品牌占比')).toBeDefined();
    expect(screen.getByText('Top 1 品牌占比').parentElement?.querySelector('dd')?.textContent).toBe('—');
    expect(screen.getByText('Promovat 1 款')).toBeDefined();
    expect(screen.getByText('100.0%')).toBeDefined();
    expect(table().getByText('广告').getAttribute('title')).toBe('Promovat');
    expect(table().getByText('Genius')).toBeDefined();
    fireEvent.click(screen.getByRole('checkbox', { name: '排除广告位 (Promovat)' }));
    expect(table().getByText('没有符合条件的商品').getAttribute('colspan')).toBe('8');
  });

  it('有可识别卖家时保留列，筛选某行时保持列布局', () => {
    render(<ListingPanel products={[item, { ...item, id: 'B1', title: 'Other', seller: 'Partner', isEmagSeller: false, isPromoted: false }]} refresh={vi.fn()}/>);
    fireEvent.click(launcher());
    expect(table().getByRole('columnheader', { name: '卖家' })).toBeDefined();
    expect(table().getByText('Partner')).toBeDefined();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Espressor' } });
    expect(table().getByRole('columnheader', { name: '卖家' })).toBeDefined();
    expect(table().queryByText('Partner')).toBeNull();
  });
});
