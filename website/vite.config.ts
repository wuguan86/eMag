import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react()],
    define: {
      __SITE_CONFIG__: JSON.stringify({
        chromeStoreUrl: environment.VITE_CHROME_STORE_URL?.trim() ?? '',
        supportEmail: environment.VITE_SUPPORT_EMAIL?.trim() || '591004761@qq.com',
      }),
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        input: ['index.html', 'privacy.html'],
      },
    },
  };
});
