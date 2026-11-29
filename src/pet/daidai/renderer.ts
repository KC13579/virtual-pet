// 默认皮肤「呆呆」的渲染器：SVG 部件 + CSS 动画
import type { ActionName, AnyAction } from '../actions';
import type { Anchors, PetRenderer } from '../renderer';
import { DAIDAI_SVG } from './svg';
import './daidai.css';

type Expr = 'happy' | 'closed' | 'squish' | undefined;

interface Spec { dur: number | null; e?: Expr; m?: 'open' }

const SPECS: Record<ActionName, Spec> = {
  idle: { dur: null },
  blink: { dur: 180 },
  tail: { dur: 2400 },
  stretch: { dur: 2400, e: 'happy', m: 'open' },
  groom: { dur: 3200, e: 'happy', m: 'open' },
  yawn: { dur: 2200, e: 'closed', m: 'open' },
  loaf: { dur: 4000, e: 'happy' },
  tilt: { dur: 1800 },
  chase_tail: { dur: 2600, e: 'happy' },
  sleep: { dur: null, e: 'closed' },
  wake: { dur: 1600, m: 'open' },
  pat_head: { dur: 1800, e: 'happy' },
  poke_body: { dur: 1400, e: 'squish', m: 'open' },
  angry: { dur: 2200, e: 'squish' },
  lifted: { dur: null, m: 'open' },
  eat_meal: { dur: 6000, e: 'happy' },
  drink: { dur: 4500, e: 'closed', m: 'open' },
  snack: { dur: 3500, e: 'happy' },
  snack_fish: { dur: 3500, e: 'happy' },
  snack_stick: { dur: 3500, e: 'happy' },
  snack_cookie: { dur: 3500, e: 'happy' },
  full: { dur: 2200, e: 'squish' },
  remind: { dur: null, m: 'open' },
  peek: { dur: null },
  peek_retreat: { dur: 900, e: 'squish' },
  wave_bye: { dur: 1800, e: 'happy', m: 'open' },
  run: { dur: null },
  jump_back: { dur: 700, e: 'happy' },
  talk: { dur: null },
};

export class DaidaiRenderer implements PetRenderer {
  readonly el: HTMLElement;
  readonly width = 200;
  readonly height = 200;
  readonly peekOffset = 62;
  private svg: SVGSVGElement;
  private fxTimer = 0;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'renderer renderer-daidai';
    this.el.innerHTML = DAIDAI_SVG;
    this.svg = this.el.querySelector('svg')!;
  }

  has(a: AnyAction) {
    return a in SPECS && a !== 'snack';
  }

  play(action: AnyAction): number | null {
    // 默认猫的通用零食用小饼干；不认识的动作按 idle 处理
    const a: ActionName = action === 'snack' ? 'snack_cookie' : action in SPECS ? (action as ActionName) : 'idle';
    const spec = SPECS[a];
    const s = this.svg;
    // 同一个动作连续播放时，先清掉再重设，CSS 动画才会重新开始
    if (s.dataset.a === a) {
      s.dataset.a = '';
      void s.getBoundingClientRect();
    }
    s.dataset.a = a;
    if (spec.e) s.dataset.e = spec.e; else delete s.dataset.e;
    if (spec.m) s.dataset.m = spec.m; else delete s.dataset.m;
    if (a === 'pat_head') this.fx('hearts');
    if (a === 'poke_body') this.fx('sparkle');
    return spec.dur;
  }

  look(dx: number, dy: number) {
    this.svg.style.setProperty('--lx', dx.toFixed(2));
    this.svg.style.setProperty('--ly', dy.toFixed(2));
  }

  blink() {
    if (this.svg.dataset.e) return; // 闭眼/笑眼时不眨
    this.svg.classList.add('blink');
    setTimeout(() => this.svg.classList.remove('blink'), 150);
  }

  hitZone(_x: number, y: number) {
    return y < 118 ? 'head' : 'body';
  }

  hitBox() {
    return { x: 30, y: 8, w: 140, h: 190 };
  }

  anchors(): Anchors {
    return { bubble: { x: 100, y: 14, side: 'top' }, sign: { x: 100, y: 143 } };
  }

  fx(kind: 'hearts' | 'sparkle') {
    const cls = kind === 'hearts' ? 'fx-hearts' : 'fx-sparkle';
    this.svg.classList.remove(cls);
    void this.svg.getBoundingClientRect();
    this.svg.classList.add(cls);
    clearTimeout(this.fxTimer);
    this.fxTimer = window.setTimeout(() => this.svg.classList.remove('fx-hearts', 'fx-sparkle'), 2200);
  }

  destroy() {
    this.el.remove();
  }
}
