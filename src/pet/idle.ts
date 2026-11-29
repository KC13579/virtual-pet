// 闲置调度：随机播放可爱的小动作 + 随机眨眼
import type { ActionName } from './actions';
import { PRIORITY } from './actions';
import type { Controller } from './controller';
import type { PetRenderer } from './renderer';

const POOL: [ActionName, number][] = [
  ['tail', 3],
  ['tilt', 2],
  ['stretch', 2],
  ['groom', 2],
  ['yawn', 1.5],
  ['loaf', 1.5],
  ['chase_tail', 1],
];

export class IdleScheduler {
  private actTimer = 0;
  private blinkTimer = 0;
  private recent: ActionName[] = [];
  paused = false;

  constructor(private ctl: Controller, private getRenderer: () => PetRenderer) {}

  start() {
    this.scheduleAct();
    this.scheduleBlink();
  }

  stop() {
    clearTimeout(this.actTimer);
    clearTimeout(this.blinkTimer);
  }

  private scheduleAct() {
    this.actTimer = window.setTimeout(() => {
      this.tryAct();
      this.scheduleAct();
    }, 8000 + Math.random() * 17000);
  }

  private scheduleBlink() {
    this.blinkTimer = window.setTimeout(() => {
      if (this.ctl.currentAction === 'idle' || this.ctl.currentAction === 'peek') this.getRenderer().blink();
      this.scheduleBlink();
    }, 2500 + Math.random() * 3500);
  }

  private tryAct() {
    if (this.paused || this.ctl.busy || this.ctl.base !== 'idle') return;
    const r = this.getRenderer();
    const pool = POOL.filter(([a]) => r.has(a)).map(([a, w]) => [a, this.recent.includes(a) ? w * 0.25 : w] as const);
    if (!pool.length) return;
    let roll = Math.random() * pool.reduce((s, [, w]) => s + w, 0);
    let pick = pool[0][0];
    for (const [a, w] of pool) {
      roll -= w;
      if (roll <= 0) { pick = a; break; }
    }
    this.recent = [pick, ...this.recent].slice(0, 3);
    this.ctl.request({ action: pick, priority: PRIORITY.idle });
  }
}
