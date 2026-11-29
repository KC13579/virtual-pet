// 计时提醒：倒计时一次 / 循环间隔 / 每天定时
import { computeNext, loadReminders, saveReminders } from '../shared/store';
import type { Reminder } from '../shared/types';

const DAILY_GRACE = 30 * 60_000; // 每天定时的提醒，错过 30 分钟以上就跳到明天

export class ReminderService {
  private list: Reminder[] = [];
  private snoozes: { at: number; title: string }[] = [];
  private timer = 0;

  constructor(private fire: (title: string) => void) {}

  async load() {
    this.list = await loadReminders();
    this.armTimer();
  }

  snooze(title: string, minutes = 5) {
    this.snoozes.push({ at: Date.now() + minutes * 60_000, title });
    this.armTimer();
  }

  async check() {
    const now = Date.now();
    let changed = false;
    for (const r of this.list) {
      if (!r.enabled || r.nextAt == null || r.nextAt > now + 500) continue;
      const late = now - r.nextAt;
      changed = true;
      if (r.kind === 'daily' && late > DAILY_GRACE) {
        r.nextAt = computeNext(r, now);
        continue;
      }
      this.fire(r.title);
      if (r.kind === 'once') {
        r.enabled = false;
        r.nextAt = null;
      } else {
        // 循环提醒：电脑睡眠错过多次时只提醒一次，然后从现在重新计时
        r.nextAt = computeNext(r, r.kind === 'daily' ? now + 1000 : now);
      }
    }
    const due = this.snoozes.filter((s) => s.at <= now + 500);
    this.snoozes = this.snoozes.filter((s) => s.at > now + 500);
    for (const s of due) this.fire(s.title);
    if (changed) await saveReminders(this.list);
    this.armTimer();
  }

  /** 心跳每 10 秒检查一次；快到点的提醒用精确定时器，保证准时 */
  private armTimer() {
    clearTimeout(this.timer);
    const times = [
      ...this.list.filter((r) => r.enabled && r.nextAt != null).map((r) => r.nextAt!),
      ...this.snoozes.map((s) => s.at),
    ];
    if (!times.length) return;
    const wait = Math.min(...times) - Date.now();
    if (wait < 15_000) this.timer = window.setTimeout(() => this.check(), Math.max(0, wait));
  }
}
