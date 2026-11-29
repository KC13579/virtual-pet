// 序列帧皮肤渲染器：按需加载图片，用完释放，保持低内存
import { convertFileSrc } from '@tauri-apps/api/core';
import { resolveAction, type ActionName } from '../actions';
import type { Anchors, PetRenderer } from '../renderer';
import type { SkinActionInfo, SkinInfo } from '../../shared/types';

/** 各动作默认是否循环、默认帧率（skin.json 没写时使用） */
const LOOPING = new Set<ActionName>(['idle', 'lifted', 'remind', 'sleep', 'peek', 'run', 'talk']);
const DEFAULT_FPS: Partial<Record<ActionName, number>> = {
  idle: 8, blink: 12, sleep: 4, peek: 6, remind: 8, run: 12, lifted: 8,
};
/** 常驻内存的动作，其余动作播放完后释放 */
const KEEP = new Set(['idle', 'blink', 'peek', 'sleep']);

export class SpriteRenderer implements PetRenderer {
  readonly el: HTMLElement;
  readonly width: number;
  readonly height: number;
  readonly peekOffset = 0;
  private img: HTMLImageElement;
  private sheetEl: HTMLDivElement;
  private timer = 0;
  private current: ActionName = 'idle';
  private looks: { dx: number; dy: number } = { dx: 0, dy: 0 };
  private cache = new Map<string, HTMLImageElement[]>();
  private k: number; // 帧像素 → 显示像素

  constructor(private skin: SkinInfo) {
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
  }

  has(a: ActionName) {
    return !!this.skin.actions[a];
  }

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
      if (!KEEP.has(key) && key !== except) this.cache.delete(key);
    }
  }

  play(action: ActionName): number | null {
    const a = resolveAction(action, (x) => this.has(x));
    this.current = a;
    clearInterval(this.timer);
    this.release(a);
    const info = this.info(a)!;
    const fps = info.fps ?? DEFAULT_FPS[a] ?? 10;
    const loop = info.loop ?? LOOPING.has(a);
    const n = info.sheet ? info.sheetFrames : info.frames.length;
    let i = 0;

    if (info.sheet) {
      this.img.style.display = 'none';
      this.sheetEl.style.display = 'block';
      this.sheetEl.style.backgroundImage = `url("${convertFileSrc(info.sheet)}")`;
      this.sheetEl.style.backgroundSize = `${n * 100}% 100%`;
      const show = () => (this.sheetEl.style.backgroundPosition = `${n > 1 ? (i / (n - 1)) * 100 : 0}% 0`);
      show();
      if (n > 1) {
        this.timer = window.setInterval(() => {
          i = loop ? (i + 1) % n : Math.min(i + 1, n - 1);
          show();
        }, 1000 / fps);
      }
    } else {
      this.sheetEl.style.display = 'none';
      this.img.style.display = 'block';
      const frames = this.load(a);
      const show = () => {
        // 探头时，如果有看向各方向的帧就用它们
        if (a === 'peek') {
          const dir = this.lookDir();
          const lf = dir && this.info(`peek_look_${dir}`)?.frames[0];
          if (lf) { this.img.src = convertFileSrc(lf); return; }
        }
        if (frames[i]) this.img.src = frames[i].src;
      };
      show();
      if (n > 1 || a === 'peek') {
        this.timer = window.setInterval(() => {
          i = loop ? (i + 1) % n : Math.min(i + 1, n - 1);
          show();
        }, 1000 / fps);
      }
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
    const dur = this.play('blink') ?? 300;
    setTimeout(() => { if (this.current === 'blink') this.play('idle'); }, dur);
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

  destroy() {
    clearInterval(this.timer);
    this.cache.clear();
    this.el.remove();
  }
}
