import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'DASHBOARD_');
  const target = env.DASHBOARD_API_TARGET || 'http://127.0.0.1:8000';
  return {
    base: './',
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5175,
      fs: { allow: ['.', '../plugin/src/utils/beijingTime.ts'] },
      proxy: { '/api/v1/admin/': target, '/health': target },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'foundation',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|dayjs|@ant-design[\\/]colors)[\\/]/ }],
          },
        },
      },
    },
  };
});
