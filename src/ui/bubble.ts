// 文字气泡：位置由皮肤锚点决定（头顶 / 嘴边），支持按钮、分页、打字机效果
export interface BubbleButton { label: string; primary?: boolean; onClick: () => void }
export interface BubbleOptions {
  buttons?: BubbleButton[];
  /** 自动消失时间（毫秒）；有按钮或 sticky 时不会自动消失 */
  duration?: number;
  sticky?: boolean;
  /** 逐字出现（为聊天功能预留） */
  typewriter?: boolean;
}
export interface BubbleAnchor { x: number; y: number; side: 'top' | 'left' | 'right' }

const PAGE_LEN = 60;

export class Bubble {
  readonly el: HTMLDivElement;
  private textEl: HTMLDivElement;
  private btnEl: HTMLDivElement;
  private timer = 0;
  private typeTimer = 0;
  private pages: string[] = [];
  private page = 0;
  private opts: BubbleOptions = {};
  private _visible = false;
  /** 气泡里有按钮或分页时需要能点击 */
  interactive = false;
  onChange: () => void = () => {};

  constructor(parent: HTMLElement, private getAnchor: () => BubbleAnchor, private bounds: () => { w: number; h: number }) {
    this.el = document.createElement('div');
    this.el.className = 'bubble';
    this.textEl = document.createElement('div');
    this.textEl.className = 'bubble-text';
    this.btnEl = document.createElement('div');
    this.btnEl.className = 'bubble-btns';
    this.el.append(this.textEl, this.btnEl);
    parent.appendChild(this.el);
    this.el.addEventListener('click', () => {
      if (this.page < this.pages.length - 1) {
        this.page++;
        this.renderPage();
      }
    });
  }

  get visible() {
    return this._visible;
  }

  show(text: string, opts: BubbleOptions = {}) {
    clearTimeout(this.timer);
    this.opts = opts;
    this.pages = [];
    for (let i = 0; i < text.length; i += PAGE_LEN) this.pages.push(text.slice(i, i + PAGE_LEN));
    if (!this.pages.length) this.pages = [''];
    this.page = 0;
    this.btnEl.replaceChildren(
      ...(opts.buttons ?? []).map((b) => {
        const el = document.createElement('button');
        el.textContent = b.label;
        if (b.primary) el.className = 'primary';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          b.onClick();
        });
        return el;
      }),
    );
    this.interactive = !!opts.buttons?.length || this.pages.length > 1;
    this.el.classList.toggle('hit', this.interactive);
    this._visible = true;
    this.renderPage();
    this.el.classList.add('show');
  }

  private renderPage() {
    clearTimeout(this.typeTimer);
    clearTimeout(this.timer);
    const last = this.page === this.pages.length - 1;
    const txt = this.pages[this.page];
    this.btnEl.style.display = last && this.btnEl.childElementCount ? '' : 'none';
    this.el.classList.toggle('more', !last);
    if (this.opts.typewriter) {
      let i = 0;
      const step = () => {
        this.textEl.textContent = txt.slice(0, ++i);
        this.position();
        if (i < txt.length) this.typeTimer = window.setTimeout(step, 45);
      };
      step();
    } else {
      this.textEl.textContent = txt;
    }
    this.position();
    if (last && !this.opts.sticky && !this.opts.buttons?.length) {
      this.timer = window.setTimeout(() => this.hide(), this.opts.duration ?? 2800);
    }
    this.onChange();
  }

  /** 按锚点放置，并限制在窗口内 */
  position() {
    const a = this.getAnchor();
    const { w: W, h: H } = this.bounds();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    let x: number, y: number;
    if (a.side === 'left') { x = a.x - w - 10; y = a.y - h / 2; }
    else if (a.side === 'right') { x = a.x + 10; y = a.y - h / 2; }
    else { x = a.x - w / 2; y = a.y - h - 10; }
    const cx = Math.max(4, Math.min(W - w - 4, x));
    const cy = Math.max(4, Math.min(H - h - 4, y));
    this.el.style.left = `${cx}px`;
    this.el.style.top = `${cy}px`;
    this.el.dataset.side = a.side;
    // 小尾巴尽量指向锚点
    this.el.style.setProperty('--tail-x', `${Math.max(14, Math.min(w - 14, a.x - cx))}px`);
    this.el.style.setProperty('--tail-y', `${Math.max(12, Math.min(h - 12, a.y - cy))}px`);
  }

  hide() {
    clearTimeout(this.timer);
    clearTimeout(this.typeTimer);
    this._visible = false;
    this.interactive = false;
    this.el.classList.remove('show', 'hit');
    this.onChange();
  }
}
