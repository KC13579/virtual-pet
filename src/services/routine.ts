// 自动作息：按本地时区定时吃饭，每 40 分钟喝一次水
import type { PetState, Settings } from '../shared/types';

const MEAL_GRACE = 30 * 60_000; // 错过饭点 30 分钟内补吃，超过就跳过
const DRINK_EVERY = 40 * 60_000;

const today = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface RoutineHooks {
  meal(time: string): void;
  drink(): void;
}

/** 检查作息，返回 petState 是否被修改 */
export function checkRoutine(state: PetState, settings: Settings, hooks: RoutineHooks, now = new Date()): boolean {
  let changed = false;
  const day = today(now);
  state.meals ??= {};
  for (const t of settings.mealTimes) {
    if (!/^\d{1,2}:\d{2}$/.test(t)) continue;
    const [h, m] = t.split(':').map(Number);
    const slot = new Date(now);
    slot.setHours(h, m, 0, 0);
    if (now.getTime() >= slot.getTime() && state.meals[t] !== day) {
      state.meals[t] = day;
      changed = true;
      if (now.getTime() - slot.getTime() <= MEAL_GRACE) hooks.meal(t);
    }
  }
  if (state.lastDrinkAt == null) {
    state.lastDrinkAt = now.getTime();
    changed = true;
  } else if (now.getTime() - state.lastDrinkAt >= DRINK_EVERY) {
    state.lastDrinkAt = now.getTime();
    changed = true;
    hooks.drink();
  }
  return changed;
}
