// 动作状态机：按优先级播放、打断、排队
import type { ActionName, AnyAction } from './actions';
import type { PetRenderer } from './renderer';

export interface ActionRequest {
  action: AnyAction;
  priority: number;
  /** 被打断或排不上时是否排队等待（吃饭、提醒等），否则直接丢弃 */
  queueable?: boolean;
  /** 一直持续，直到调用 release()（拖动、提醒、奔跑） */
  hold?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface ActionHandle { release(): void }

export class Controller {
  private current: ActionRequest | null = null;
  private queue: ActionRequest[] = [];
  private timer = 0;
  /** 当前没有动作时播放的基础动作（idle / sleep / peek） */
  private baseAction: ActionName = 'idle';
  /** 免打扰：不播放任何动作，新的请求直接丢弃 */
  private suspended = false;

  constructor(private renderer: PetRenderer) {
    renderer.play('idle');
  }

  setRenderer(r: PetRenderer) {
    clearTimeout(this.timer);
    this.renderer = r;
    if (this.suspended) r.pause?.();
    else if (this.current) {
      const req = this.current;
      const dur = this.renderer.play(req.action);
      if (!req.hold) this.timer = window.setTimeout(() => this.finish(req), dur ?? 3000);
    } else this.renderer.play(this.baseAction);
  }

  get busy() {
    return this.current !== null;
  }
  get currentAction(): AnyAction {
    return this.current?.action ?? this.baseAction;
  }

  setBase(a: ActionName) {
    if (this.baseAction === a) return;
    this.baseAction = a;
    if (!this.current && !this.suspended) this.renderer.play(a);
  }
  get base() {
    return this.baseAction;
  }

  request(req: ActionRequest): ActionHandle {
    const cur = this.current;
    if (this.suspended) {
      queueMicrotask(() => req.onEnd?.());
      return { release() {} };
    }
    if (!cur || req.priority > cur.priority) {
      if (cur) this.interrupt(cur);
      this.start(req);
    } else if (req.queueable) {
      this.enqueue(req);
    } else {
      // 丢弃
      queueMicrotask(() => req.onEnd?.());
      return { release() {} };
    }
    return { release: () => this.release(req) };
  }

  private enqueue(req: ActionRequest) {
    const i = this.queue.findIndex((q) => q.priority < req.priority);
    if (i < 0) this.queue.push(req);
    else this.queue.splice(i, 0, req);
  }

  private interrupt(cur: ActionRequest) {
    clearTimeout(this.timer);
    this.current = null;
    if (cur.queueable) this.enqueue(cur);
    else cur.onEnd?.();
  }

  private start(req: ActionRequest) {
    this.current = req;
    const dur = this.renderer.play(req.action);
    req.onStart?.();
    if (!req.hold) {
      // 单次动作：播完自动结束；循环动作但不是 hold：播 3 秒
      this.timer = window.setTimeout(() => this.finish(req), dur ?? 3000);
    }
  }

  private release(req: ActionRequest) {
    if (this.current === req) this.finish(req);
    else {
      const i = this.queue.indexOf(req);
      if (i >= 0) {
        this.queue.splice(i, 1);
        req.onEnd?.();
      }
    }
  }

  private finish(req: ActionRequest) {
    if (this.current !== req) return;
    clearTimeout(this.timer);
    this.current = null;
    req.onEnd?.();
    const next = this.queue.shift();
    if (next) this.start(next);
    else this.renderer.play(this.baseAction);
  }

  /** 停下一切动作（免打扰）。正在播放和排队的动作都会收到 onEnd，不会留下悬空状态 */
  suspend() {
    if (this.suspended) return;
    this.suspended = true;
    clearTimeout(this.timer);
    const ended = [...(this.current ? [this.current] : []), ...this.queue];
    this.current = null;
    this.queue = [];
    for (const req of ended) req.onEnd?.();
    this.renderer.pause?.();
  }

  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    this.renderer.play(this.baseAction);
  }

  /** 取消所有动作（切换皮肤、退出时用） */
  clear() {
    clearTimeout(this.timer);
    this.queue = [];
    this.current = null;
    this.renderer.play(this.baseAction);
  }
}
