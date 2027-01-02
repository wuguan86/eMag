export function normalizeAccountApiOrigin(value: string | undefined): string {
  if (!value?.trim()) return '';
  try {
    const url = new URL(value.trim());
    const localHost = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
    if ((url.protocol === 'https:' || localHost) && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch { /* 配置错误在构建时给出统一中文提示。 */ }
  throw new Error('账号服务地址必须是 HTTPS 站点根地址，本地测试仅允许回环地址使用 HTTP。');
}
