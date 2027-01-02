import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };
import { normalizeGpsrApiOrigin } from './src/config/gpsrApi.ts';
import { normalizeAccountApiOrigin } from './src/config/accountApi.ts';
import { releaseDisclosures } from './scripts/release/disclosures.ts';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_');
  const localMode = mode !== 'production';
  const localApiOrigin = environment.VITE_LOCAL_API_ORIGIN?.trim() || 'http://127.0.0.1:8000';
  const localWebOrigin = environment.VITE_LOCAL_WEB_ORIGIN?.trim() || 'http://127.0.0.1:5173';
  const origin = normalizeGpsrApiOrigin(localMode ? localApiOrigin : environment.VITE_GPSR_API_ORIGIN);
  const accountOrigin = normalizeAccountApiOrigin(localMode ? localApiOrigin
    : environment.VITE_ACCOUNT_API_ORIGIN?.trim() || 'https://emag.toutouapp.cn');
  const accountWebOrigin = normalizeAccountApiOrigin(localMode ? localWebOrigin
    : environment.VITE_ACCOUNT_WEB_ORIGIN?.trim() || 'https://emag.toutouapp.cn');
  const hostPermissions = new Set(manifest.host_permissions);
  if (origin) {
    // Chrome 主机匹配规则按协议和主机授权，实际 API 请求仍使用配置中的完整来源和端口。
    const url = new URL(origin);
    hostPermissions.add(`${url.protocol}//${url.hostname}/*`);
  }
  if (accountOrigin) hostPermissions.add(`${new URL(accountOrigin).protocol}//${new URL(accountOrigin).hostname}/*`);
  return {
    plugins: [react(), tailwindcss(), crx({ manifest: { ...manifest, host_permissions: [...hostPermissions] } }),
      releaseDisclosures(environment, process.cwd())],
    define: {
      'import.meta.env.VITE_ACCOUNT_API_ORIGIN': JSON.stringify(accountOrigin),
      'import.meta.env.VITE_ACCOUNT_WEB_ORIGIN': JSON.stringify(accountWebOrigin),
      'import.meta.env.VITE_GPSR_API_ORIGIN': JSON.stringify(origin),
    },
    // 离线中文字体是按需加载的完整资源，体积阈值覆盖此已知资源而非首屏脚本。
    build: { target: 'chrome120', chunkSizeWarningLimit: 5000 },
  };
});
