// 入口：没有 view 参数 → 桌宠窗口；有 view 参数 → 设置/提醒/起名窗口
const view = new URLSearchParams(location.search).get('view');

if (view) {
  import('./panel/panel').then((m) => m.startPanel(view));
} else {
  import('./pet/app').then((m) => m.startPet());
}
