// 入口：没有 view 参数 → 桌宠窗口；有 view 参数 → 设置/提醒/起名窗口
const view = new URLSearchParams(location.search).get('view');

if (view) {
  import('./panel/panel').then((m) => m.startPanel(view));
} else {
  import('./pet/app').then((m) => m.startPet());
}

// 调试：把前端错误转发到 Rust 日志（仅 DAIDAI_DEBUG 时输出）
import { api } from './shared/ipc';
window.addEventListener('error', (e) => api.log(`error: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => api.log(`rejection: ${String(e.reason)}`));
