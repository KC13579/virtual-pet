// 序列帧皮肤渲染器：按需加载图片，用完释放，保持低内存
import { convertFileSrc } from '@tauri-apps/api/core';
import { resolveAction, type ActionName, type AnyAction } from '../actions';
import type { Anchors, PetRenderer } from '../renderer';
import type { InputKind, SkinActionInfo, SkinForm, SkinInfo } from '../../shared/types';

/** 各动作默认是否循环、默认帧率（skin.json 没写时使用） */
const LOOPING = new Set<ActionName>(['idle', 'lifted', 'remind', 'sleep', 'peek', 'run', 'talk']);
const DEFAULT_FPS: Partial<Record<ActionName, number>> = {
  idle: 8, blink: 12, sleep: 4, peek: 6, remind: 8, run: 12, lifted: 8,
};
/** 常驻内存的动作，其余动作播放完后释放 */
const KEEP = new Set(['idle', 'blink', 'peek', 'sleep']);
/** 一个待机动作至少播放这么久，才可能换成另一个待机动作 */
const IDLE_SWITCH_MS = 45000;
const isIdleKey = (k: string) => k === 'idle' || /^idle_[A-Za-z0-9]+$/.test(k);

export class SpriteRenderer implements PetRenderer {
  readonly el: HTMLElement;
  readonly width: number;
  readonly height: number;
  readonly peekOffset = 0;
  private img: HTMLImageElement;
  private sheetEl: HTMLDivElement;
  private timer = 0;
  private blinkTimer = 0;
  private generation = 0;
  private activeForm: SkinForm | undefined;
  private current: AnyAction = 'idle';
  private currentKey = 'idle';
  /** 当前这个待机动作从什么时候开始播（眨眼不会重置它） */
  private idleSince = 0;
  private looks: { dx: number; dy: number } = { dx: 0, dy: 0 };
  private cache = new Map<string, HTMLImageElement[]>();
  private k: number; // 帧像素 → 显示像素
  /** 键盘 / 鼠标反应的叠加图层 */
  private overlays: Partial<Record<InputKind, HTMLImageElement>> = {};
  private lit: Record<InputKind, boolean> = { keyboard: false, mouse: false };

  constructor(readonly skin: SkinInfo, formId?: string) {
    this.activeForm = skin.forms?.find((f) => f.id === formId) ?? skin.forms?.[0];
    const [fw, fh] = skin.frameSize;
    this.width = skin.displayWidth;
    this.height = Math.round((skin.displayWidth * fh) / fw);
    this.k = this.width / fw;
    this.el = document.createElement('div');
    this.el.className = 'renderer renderer-sprite';
    this.el.style.cssText = `width:${this.width}px;height:${this.height}px;position:relative;`;
    this.img = document.createElement('img');
    this.img.draggable = false;
    this.img.style.cssText = 'width:100%;height:100%;display:block;image-rendering:auto;';
    this.sheetEl = document.createElement('div');
    this.sheetEl.style.cssText = 'position:absolute;inset:0;background-repeat:no-repeat;display:none;';
    this.el.append(this.img, this.sheetEl);
    this.loadOverlays();
  }

  get form() { return this.activeForm; }
  get inputReactions() { return this.activeForm?.inputReactions ?? this.skin.inputReactions; }

  setForm(id: string) {
    const next = this.skin.forms?.find((f) => f.id === id);
    if (!next || next === this.activeForm) return;
    this.activeForm = next;
    this.lit = { keyboard: false, mouse: false };
    this.loadOverlays();
    this.play(this.current === 'blink' ? 'idle' : this.current);
  }

  private loadOverlays() {
    for (const ov of Object.values(this.overlays)) ov?.remove();
    this.overlays = {};
    for (const kind of ['keyboard', 'mouse'] as const) {
      const src = this.inputReactions?.[kind]?.overlay;
      if (!src) continue;
      const ov = document.createElement('img');
      ov.className = 'input-overlay';
      ov.draggable = false;
      ov.src = convertFileSrc(src);
      this.el.appendChild(ov);
      this.overlays[kind] = ov;
    }
  }

  setInputLit(kind: InputKind, lit: boolean) {
    this.lit[kind] = lit;
    this.updateOverlays();
  }

  /** 叠加图只在 showDuring 列出的动作里显示，避免角色在跳、在吃东西时键盘还飘在原地 */
  private updateOverlays() {
    for (const kind of ['keyboard', 'mouse'] as const) {
      const ov = this.overlays[kind];
      if (!ov) continue;
      const during = this.inputReactions?.[kind]?.showDuring ?? ['idle'];
      const allowed = during.includes(this.currentKey) || during.includes(this.current) || (during.includes('idle') && isIdleKey(this.currentKey));
      ov.classList.toggle('on', this.lit[kind] && allowed);
    }
  }

  has(a: AnyAction) {
    return !!this.skin.actions[this.actionKey(a)];
  }

  private actionKey(a: string) { return this.activeForm?.actions[a] ?? a; }

  private info(a: string): SkinActionInfo | undefined {
    return this.skin.actions[a];
  }

  private load(a: string): HTMLImageElement[] {
    const cached = this.cache.get(a);
    if (cached) return cached;
    const info = this.info(a);
    if (!info) return [];
    const imgs = info.frames.map((p) => {
      const im = new Image();
      im.src = convertFileSrc(p);
      im.decode?.().catch(() => {});
      return im;
    });
    this.cache.set(a, imgs);
    return imgs;
  }

  private release(except: string) {
    for (const key of [...this.cache.keys()]) {
      if (!KEEP.has(key) && key !== this.actionKey('idle') && key !== except) this.cache.delete(key);
    }
  }

  /** 皮肤里所有的待机动作：idle 以及 idle_2、idle_sit 这类变体 */
  private idleKeys(): string[] {
    // 一个形态声明了专用 idle，就保持这个形态，不能随机跳回无键鼠待机。
    if (this.activeForm?.actions.idle) return [this.actionKey('idle')];
    return Object.keys(this.skin.actions).filter(isIdleKey);
  }

  /** 按权重随机挑一个待机动作，有多个时尽量不和上一个重复 */
  private pickIdle(): string {
    const keys = this.idleKeys();
    if (keys.length <= 1) return keys[0] ?? 'idle';
    const pool = keys.filter((k) => k !== this.currentKey);
    const weight = (k: string) => Math.max(0, this.info(k)?.weight ?? 1);
    const total = pool.reduce((sum, k) => sum + weight(k), 0);
    if (total <= 0) return this.actionKey('idle');
    let roll = Math.random() * total;
    for (const k of pool) {
      roll -= weight(k);
      if (roll <= 0) return k;
    }
    return pool[pool.length - 1];
  }

  play(action: AnyAction): number | null {
    clearTimeout(this.blinkTimer);
    this.generation++;
    const a = resolveAction(action, (x) => this.has(x));
    this.current = a;
    if (a !== 'idle') return this.playKey(this.actionKey(a), a);
    this.idleSince = Date.now();
    return this.playKey(this.pickIdle(), a);
  }

  /** 播放某个动作文件夹（key 可以是 idle 的变体） */
  private playKey(key: string, a: AnyAction): number | null {
    this.currentKey = key;
    this.updateOverlays();
    clearInterval(this.timer);
    this.release(key);
    const info = this.info(key)!;
    const fps = Math.max(0.5, Math.min(60, info.fps ?? DEFAULT_FPS[a as ActionName] ?? 10));
    const loop = a === 'idle' || (info.loop ?? LOOPING.has(a as ActionName));
    const n = info.sheet ? info.sheetFrames : info.frames.length;
    const isIdle = a === 'idle' && this.idleKeys().length > 1;
    // loopFrom：第一遍完整播放，之后只重复从该帧到最后一帧（例如入睡只发生一次，之后只循环呼吸）
    const from = info.loopFrom;
    const loopStart = Number.isInteger(from) && from! >= 1 && from! <= n ? from! - 1 : 0;
    let i = 0;

    let show: () => void;
    if (info.sheet) {
      this.img.style.display = 'none';
      this.sheetEl.style.display = 'block';
      this.sheetEl.style.backgroundImage = `url("${convertFileSrc(info.sheet)}")`;
      this.sheetEl.style.backgroundSize = `${n * 100}% 100%`;
      show = () => (this.sheetEl.style.backgroundPosition = `${n > 1 ? (i / (n - 1)) * 100 : 0}% 0`);
    } else {
      this.sheetEl.style.display = 'none';
      this.img.style.display = 'block';
      const frames = this.load(key);
      show = () => {
        // 探头时，如果有看向各方向的帧就用它们
        if (a === 'peek') {
          const dir = this.lookDir();
          const lf = dir && this.info(this.actionKey(`peek_look_${dir}`))?.frames[0];
          if (lf) { this.img.src = convertFileSrc(lf); return; }
        }
        if (frames[i]) this.img.src = frames[i].src;
      };
    }
    show();
    if (n > 1 || a === 'peek' || isIdle) {
      this.timer = window.setInterval(() => {
        const next = i + 1;
        // 待机时，每播完一轮（且至少过了 45 秒）就有一半机会换一个待机动作
        if (isIdle && next >= n && Date.now() - this.idleSince > IDLE_SWITCH_MS && Math.random() < 0.5) {
          this.idleSince = Date.now();
          this.playKey(this.pickIdle(), 'idle');
          return;
        }
        i = loop ? (next < n ? next : loopStart) : Math.min(next, n - 1);
        show();
        if (!loop && next >= n - 1) clearInterval(this.timer);
      }, 1000 / fps);
    }
    return loop ? null : Math.round((n * 1000) / fps);
  }

  private lookDir(): string | null {
    const { dx, dy } = this.looks;
    if (Math.abs(dx) < 0.35 && Math.abs(dy) < 0.35) return null;
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }

  look(dx: number, dy: number) {
    this.looks = { dx, dy };
  }

  blink() {
    if (this.current !== 'idle' || !this.has('blink')) return;
    const back = this.currentKey;
    const dur = this.play('blink') ?? 300;
    const generation = this.generation;
    // 眨完眼回到刚才那个待机动作
    this.blinkTimer = window.setTimeout(() => {
      if (this.current === 'blink' && this.generation === generation) {
        this.current = 'idle';
        this.playKey(back, 'idle');
      }
    }, dur);
  }

  hitZone(x: number, y: number): 'head' | 'body' {
    const head = this.skin.hitAreas?.head;
    if (head && head.length === 4) {
      const [l, t, r, b] = head.map((v) => v * this.k);
      return x >= l && x <= r && y >= t && y <= b ? 'head' : 'body';
    }
    return y < this.height * 0.5 ? 'head' : 'body';
  }

  hitBox() {
    const peek = this.skin.hitAreas?.peek;
    if (this.current.startsWith('peek') && peek?.length === 4) {
      return { x: peek[0] * this.k, y: peek[1] * this.k, w: (peek[2] - peek[0]) * this.k, h: (peek[3] - peek[1]) * this.k };
    }
    const areas = [this.skin.hitAreas?.head, this.skin.hitAreas?.body].filter((a): a is number[] => !!a && a.length === 4);
    if (!areas.length) return { x: this.width * 0.1, y: this.height * 0.05, w: this.width * 0.8, h: this.height * 0.92 };
    const l = Math.min(...areas.map((a) => a[0])) * this.k;
    const t = Math.min(...areas.map((a) => a[1])) * this.k;
    const r = Math.max(...areas.map((a) => a[2])) * this.k;
    const b = Math.max(...areas.map((a) => a[3])) * this.k;
    return { x: l, y: t, w: r - l, h: b - t };
  }

  anchors(): Anchors {
    const an = this.skin.anchors ?? {};
    const b = an.bubble?.length === 2 ? an.bubble : [this.skin.frameSize[0] / 2, this.skin.frameSize[1] * 0.06];
    const s = an.sign?.length === 2 ? an.sign : [this.skin.frameSize[0] / 2, this.skin.frameSize[1] * 0.7];
    return {
      bubble: { x: b[0] * this.k, y: b[1] * this.k, side: an.bubbleSide ?? 'top' },
      sign: { x: s[0] * this.k, y: s[1] * this.k },
    };
  }

  fx() {}

  pause() {
    clearInterval(this.timer);
    clearTimeout(this.blinkTimer);
    this.generation++;
    this.cache.clear();
  }

  destroy() {
    this.pause();
    this.el.remove();
  }
}
