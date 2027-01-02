export async function readAccountRequestError(response: Response): Promise<string> {
  const body = await response.json().catch(() => ({})) as { detail?: unknown };
  if (typeof body.detail === 'string' && body.detail.trim()) return body.detail;
  if (response.status === 404) {
    return '账号服务登录接口返回 404，请检查线上账号 API 路由配置或后端部署版本。';
  }
  return '账号请求失败，请稍后重试。';
}
