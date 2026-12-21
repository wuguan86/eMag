import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FeedbackDialog } from '../src/components/FeedbackDialog';

vi.mock('../src/config/feedback', () => ({
  feedbackConfig: { email: 'support@example.com' },
  getExtensionVersion: () => '1.1.0',
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('显示邮件链接和复制操作，并保留焦点循环', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<FeedbackDialog onClose={() => {}}/>);
  expect(screen.getByText('eMAG 定制开发').tagName).toBe('STRONG');
  const close = screen.getByRole('button', { name: '关闭反馈' });
  fireEvent.keyDown(close, { key: 'Tab' });
  const email = screen.getByRole('link', { name: 'support@example.com' });
  expect(email.getAttribute('href')).toBe('mailto:support@example.com');
  expect(document.activeElement).toBe(email);
  fireEvent.keyDown(email, { key: 'Tab' });
  const copy = screen.getByRole('button', { name: '复制' });
  expect(document.activeElement).toBe(copy);
  fireEvent.click(copy);
  await waitFor(() => expect(copy.textContent).toBe('已复制'));
  expect(writeText).toHaveBeenCalledWith('support@example.com');
  fireEvent.keyDown(copy, { key: 'Tab' });
  expect(document.activeElement).toBe(close);
});

it('剪贴板拒绝访问时提示手动复制，不显示成功状态', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('访问被拒绝')) } });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  render(<FeedbackDialog onClose={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: '复制' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('请手动复制邮箱'));
  expect(screen.getByRole('button', { name: '复制' })).toBeTruthy();
});

it('展示微信二维码，复制微信号失败时可提示手动复制并重试', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error('访问被拒绝')).mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  render(<FeedbackDialog onClose={() => {}} showWechat/>);

  expect(screen.getByRole('img', { name: '微信联系二维码' })).toBeTruthy();
  expect(screen.getByText('18271482706')).toBeTruthy();
  const copyWechat = screen.getByRole('button', { name: '复制微信号' });
  fireEvent.click(copyWechat);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('请手动复制微信号'));
  fireEvent.click(copyWechat);
  await waitFor(() => expect(copyWechat.textContent?.trim()).toBe('已复制'));
  expect(screen.getByRole('status').textContent).toBe('');
  expect(writeText).toHaveBeenCalledWith('18271482706');
  expect(screen.getByRole('button', { name: /^复制$/ })).toBeTruthy();
});
