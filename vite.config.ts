import { defineConfig } from 'vite';

// Tauri 推荐配置：固定端口，构建目标匹配系统 WebView
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari15',
    minify: 'esbuild',
    sourcemap: false,
  },
});
