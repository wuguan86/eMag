import { describe, expect, it } from 'vitest';
import { readAccountRequestError } from '../src/utils/accountResponse';

describe('账号服务错误提示', () => {
  it('指出账号路由返回 404 的部署问题', async () => {
    const response = new Response('<html>not found</html>', {
      status: 404, headers: { 'Content-Type': 'text/html' },
    });
    await expect(readAccountRequestError(response)).resolves.toContain('账号 API 路由配置');
  });

  it('保留账号服务返回的业务错误', async () => {
    const response = Response.json({ detail: '手机号或密码错误。' }, { status: 401 });
    await expect(readAccountRequestError(response)).resolves.toBe('手机号或密码错误。');
  });
});
