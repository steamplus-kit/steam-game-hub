import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@steam/career-core': path.resolve(__dirname, '../../packages/career-core/src/index.ts'),
      '@steam/data-core': path.resolve(__dirname, '../../packages/data-core/src/index.ts'),
      '@steam/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
      '@steam/steamkit/ai/components': path.resolve(__dirname, '../../packages/steamkit/src/ai/components/index.ts'),
      '@steam/steamkit/identifiers': path.resolve(__dirname, '../../packages/steamkit/src/identifiers/index.ts'),
      '@steam/steamkit/constants': path.resolve(__dirname, '../../packages/steamkit/src/constants/index.ts'),
      '@steam/steamkit/community': path.resolve(__dirname, '../../packages/steamkit/src/community/index.ts'),
      '@steam/steamkit/internal': path.resolve(__dirname, '../../packages/steamkit/src/client/internal/index.ts'),
      '@steam/steamkit/lowprice': path.resolve(__dirname, '../../packages/steamkit/src/lowprice/index.ts'),
      '@steam/steamkit/ai/react': path.resolve(__dirname, '../../packages/steamkit/src/ai/react/index.ts'),
      '@steam/steamkit/client': path.resolve(__dirname, '../../packages/steamkit/src/client/index.ts'),
      '@steam/steamkit/policy': path.resolve(__dirname, '../../packages/steamkit/src/policy/index.ts'),
      '@steam/steamkit/types': path.resolve(__dirname, '../../packages/steamkit/src/types/index.ts'),
      '@steam/steamkit/utils': path.resolve(__dirname, '../../packages/steamkit/src/utils/index.ts'),
      '@steam/steamkit/ai': path.resolve(__dirname, '../../packages/steamkit/src/ai/index.ts'),
      '@steam/steamkit': path.resolve(__dirname, '../../packages/steamkit/src/index.ts'),
      '@steam/sync-core': path.resolve(__dirname, '../../packages/sync-core/src/index.ts'),
      '@steam/achievement-core': path.resolve(__dirname, '../../packages/achievement-core/src/index.ts'),
      '@steam/steam-client': path.resolve(__dirname, '../../packages/steam-client/src/index.ts'),
      '@steam/steam-client/types': path.resolve(__dirname, '../../packages/steam-client/src/types/index.ts'),
    },
  },
  optimizeDeps: {
    exclude: ['@tauri-apps/api', '@tauri-apps/plugin-store', '@steam/steam-client'],
  },
  server: {
    proxy: {
      // Steam Web API 代理（SyncEngine 使用 /api/steam/* 路径）
      '/api/steam': {
        target: 'https://api.steampowered.com',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api\/steam/, ''),
      },
      // Steam Web API 代理（family-service 使用 /api/steamweb/* 路径）
      '/api/steamweb': {
        target: 'https://api.steampowered.com',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api\/steamweb/, ''),
      },
      // Steam Store Internal API 代理（P0 端点：appdetails / reviews / wishlist 等）
      '/api/steamstore': {
        target: 'https://store.steampowered.com',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api\/steamstore/, ''),
      },
      // Steam Community 代理（好友游戏库 XML/HTML 页面抓取等）
      '/api/steamcommunity': {
        target: 'https://steamcommunity.com',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api\/steamcommunity/, ''),
      },
      // Auth Service 代理（认证增强请求，自动注入 Cookie/Token）
      '/api/proxy/steamweb': {
        target: 'http://127.0.0.1:9876',
        changeOrigin: true,
      },
      '/api/proxy/store': {
        target: 'http://127.0.0.1:9876',
        changeOrigin: true,
      },
      '/api/proxy/community': {
        target: 'http://127.0.0.1:9876',
        changeOrigin: true,
      },
      // Auth Service 直连（WebSocket 状态推送、Cookie 获取等）
      '/api/stoauth': {
        target: 'http://127.0.0.1:9876',
        changeOrigin: true,
      },
    },

  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/echarts') || id.includes('node_modules/echarts-for-react')) {
            return 'echarts';
          }
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    // 测试环境别名：Tauri 通知插件尚未安装，用 stub 避免导入解析失败。
    // 仅影响 vitest，不影响生产构建。
    alias: {
      '@tauri-apps/plugin-notification': path.resolve(__dirname, './src/test/stubs/tauri-plugin-notification.ts'),
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
    },
  },
});
