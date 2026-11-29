// 闲置调度：随机播放可爱的小动作 + 随机眨眼
import type { ActionName, AnyAction } from './actions';
import { PRIORITY } from './actions';
import type { Controller } from './controller';
import type { PetRenderer } from './renderer';
import type { SkinIdleBehavior } from '../shared/types';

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
  private recent: AnyAction[] = [];
  private lastPlayed = new Map<string, number>();
  paused = false;

  constructor(
    private ctl: Controller,
    private getRenderer: () => PetRenderer,
    private getBehaviors: () => SkinIdleBehavior[] = () => [],
    private onBehavior: (behavior: SkinIdleBehavior) => void = () => {},
  ) {}

  reset() {
    this.recent = [];
    this.lastPlayed.clear();
  }

  start() {
    this.stop();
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
    }, 40000 + Math.random() * 10000);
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
    const now = Date.now();
    const custom = this.getBehaviors().filter((b) => r.has(b.action) &&
      (!this.lastPlayed.has(b.action) || now - this.lastPlayed.get(b.action)! >= b.cooldownMs));
    const pool = [
      ...POOL.filter(([a]) => r.has(a)).map(([action, weight]) => ({ action, weight, behavior: undefined as SkinIdleBehavior | undefined })),
      ...custom.map((b) => ({ action: b.action, weight: b.weight, behavior: b })),
    ].map((b) => ({ ...b, weight: this.recent.includes(b.action) ? b.weight * 0.25 : b.weight }));
    if (!pool.length) return;
    let roll = Math.random() * pool.reduce((s, b) => s + b.weight, 0);
    let pick = pool[0];
    for (const b of pool) {
      roll -= b.weight;
      if (roll <= 0) { pick = b; break; }
    }
    this.ctl.request({
      action: pick.action,
      priority: PRIORITY.idle,
      onStart: () => {
        this.recent = [pick.action, ...this.recent].slice(0, 3);
        if (pick.behavior) {
          this.lastPlayed.set(pick.action, Date.now());
          this.onBehavior(pick.behavior);
        }
      },
    });
  }
}
