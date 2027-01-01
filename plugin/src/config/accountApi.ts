export function normalizeAccountApiOrigin(value: string | undefined): string {
  if (!value?.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch { /* 配置错误在构建时给出统一中文提示。 */ }
  throw new Error('账号服务地址必须是 HTTPS 站点根地址。');
}
