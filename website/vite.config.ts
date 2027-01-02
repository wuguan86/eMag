import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { prerenderPublicPages } from './build/prerender.ts';
import { publicPages } from './src/publicPages.ts';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_');
  const gpsrApiTarget = environment.VITE_GPSR_API_ORIGIN?.trim() || 'https://emag.toutouapp.cn';
  const accountApiTarget = environment.VITE_ACCOUNT_API_ORIGIN?.trim() || 'https://emag.toutouapp.cn';
  const accountProxy = { target: accountApiTarget, changeOrigin: true, secure: true };
  return {
    server: {
      fs: { allow: ['.', '../plugin/src', '../plugin/node_modules'] },
      proxy: {
        '/api/v1/gpsr/names/translate': accountProxy,
        '/api/v1/gpsr/names': { target: gpsrApiTarget, changeOrigin: true, secure: true },
        '/api/v1/auth': accountProxy,
        '/api/v1/membership': accountProxy,
      },
    },
    resolve: { dedupe: ['react', 'react-dom'] },
    plugins: [react(), prerenderPublicPages()],
    define: {
      __SITE_CONFIG__: JSON.stringify({
        chromeStoreUrl: environment.VITE_CHROME_STORE_URL?.trim() ?? '',
        supportEmail: environment.VITE_SUPPORT_EMAIL?.trim() || '591004761@qq.com',
        buildYear: new Date().getFullYear(),
      }),
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        input: publicPages.map((page) => page.file),
      },
      emptyOutDir: true,
    },
  };
});
