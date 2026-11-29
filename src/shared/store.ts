// 设置、提醒、桌宠状态的读写（数据保存在 Rust 端的 data.json）
import { api } from './ipc';
import type { PetState, Reminder, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  name: '呆呆',
  named: false,
  scale: 1,
  waterNudge: true,
  mealTimes: ['08:00', '12:00', '18:00'],
  skin: 'default',
  alwaysNotify: false,
  sound: false,
  skinPreferences: {},
};

export async function loadSettings(): Promise<Settings> {
  const s = await api.getData<Partial<Settings>>('settings');
  return { ...DEFAULT_SETTINGS, ...(s ?? {}), skinPreferences: s?.skinPreferences ?? {} };
}
export const saveSettings = (s: Settings) => api.setData('settings', s);

export async function loadReminders(): Promise<Reminder[]> {
  return (await api.getData<Reminder[]>('reminders')) ?? [];
}
export const saveReminders = (r: Reminder[]) => api.setData('reminders', r);

export async function loadPetState(): Promise<PetState> {
  return (await api.getData<PetState>('petState')) ?? {};
}
export const savePetState = (p: PetState) => api.setData('petState', p);

/** 计算提醒的下一次触发时间 */
export function computeNext(r: Reminder, from: number): number | null {
  if (r.kind === 'once' || r.kind === 'interval') {
    const m = Math.max(1, r.minutes ?? 15);
    return from + m * 60_000;
  }
  const [hh, mm] = (r.time ?? '09:00').split(':').map(Number);
  const d = new Date(from);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= from) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function describeReminder(r: Reminder): string {
  if (r.kind === 'once') return `${r.minutes} 分钟后提醒一次`;
  if (r.kind === 'interval') return `每 ${r.minutes} 分钟`;
  return `每天 ${r.time}`;
}
