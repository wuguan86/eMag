export type Api = <T>(path: string, options?: { body?: object; signal?: AbortSignal }) => Promise<T>;

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createApi(token?: string, onUnauthorized?: () => void): Api {
  return async (path, { body, signal } = {}) => {
    const headers = new Headers({ Accept: 'application/json' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (body) headers.set('Content-Type', 'application/json');
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
    const contentType = response.headers.get('Content-Type') ?? '';
    if (response.status === 401 && token) onUnauthorized?.();
    const data = response.status !== 204 && contentType.includes('application/json') ? await response.json() : undefined;
    if (!response.ok) {
      const fallback = response.status === 403 ? '当前账号无管理权限。' : `请求失败（${response.status}）。`;
      throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : fallback);
    }
    if (response.status !== 204 && data === undefined) throw new Error('服务返回了无法读取的响应。');
    return data;
  };
}

export function requestError(error: unknown): string {
  return error instanceof ApiError ? error.message : '请求未能完成，请检查网络和服务状态后重试。';
}

export function apiPath(endpoint: string): string {
  return `/api/v1/admin${endpoint}`;
}
