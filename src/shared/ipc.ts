// 前端与 Rust 后端通信的薄封装
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { AppInfo, HitRect, SkinInfo } from './types';

export const api = {
  getData: <T>(key: string) => invoke<T | null>('get_data', { key }),
  setData: (key: string, value: unknown) => invoke<void>('set_data', { key, value }),
  setHitRects: (rects: HitRect[]) => invoke<void>('set_hit_rects', { rects }),
  setInteraction: (tracking: boolean, force: boolean) => invoke<void>('set_interaction', { tracking, force }),
  idleSeconds: () => invoke<number>('system_idle_seconds'),
  openPanel: (view: 'welcome' | 'reminders' | 'settings') => invoke<void>('open_panel', { view }),
  quit: () => invoke<void>('quit_app'),
  listSkins: () => invoke<SkinInfo[]>('list_skins'),
  openSkinsDir: () => invoke<string>('open_skins_dir'),
  getAutostart: () => invoke<boolean>('get_autostart'),
  setAutostart: (enabled: boolean) => invoke<void>('set_autostart', { enabled }),
  appInfo: () => invoke<AppInfo>('app_info'),
  log: (msg: string) => invoke<void>('debug_log', { msg }).catch(() => {}),
  setInputWatch: (enabled: boolean) => invoke<void>('set_input_watch', { enabled }),
  setDnd: (enabled: boolean) => invoke<void>('set_dnd', { enabled }),
  trayIconHidden: () => invoke<boolean>('tray_icon_hidden'),
  setClickThrough: (enabled: boolean) => invoke<void>('set_click_through', { enabled }),
  setTrayTooltip: (text: string) => invoke<void>('set_tray_tooltip', { text }),
};

export function on<T>(event: string, cb: (payload: T) => void) {
  return listen<T>(event, (e) => cb(e.payload));
}
