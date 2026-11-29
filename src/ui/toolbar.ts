// 悬浮功能栏：竖排圆形按钮，自动出现在空间更大的一侧
export interface ToolbarItem {
  id: string;
  label: string;
  icon: string;
  onClick: () => void;
}

export class Toolbar {
  readonly el: HTMLDivElement;
  private _visible = false;
  side: 'left' | 'right' = 'left';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'toolbar';
    parent.appendChild(this.el);
  }

  get visible() {
    return this._visible;
  }

  /** 按钮列表是可配置的，以后加「聊天」只需多传一项 */
  setItems(items: ToolbarItem[]) {
    this.el.replaceChildren(
      ...items.map((it) => {
        const b = document.createElement('button');
        b.className = 'tb-btn';
        b.dataset.id = it.id;
        b.innerHTML = it.icon;
        const tip = document.createElement('span');
        tip.className = 'tip';
        tip.textContent = it.label; // 皮肤提供的名字按纯文本显示
        b.appendChild(tip);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          it.onClick();
        });
        return b;
      }),
    );
  }

  /** 在按钮旁显示一个持续的确认提示（如「真的要走吗？」），传 null 取消 */
  setConfirm(id: string, text: string | null) {
    const b = this.el.querySelector<HTMLButtonElement>(`.tb-btn[data-id="${id}"]`);
    if (!b) return;
    b.classList.toggle('confirm', !!text);
    const tip = b.querySelector('.tip')!;
    if (text) {
      tip.setAttribute('data-orig', tip.getAttribute('data-orig') ?? tip.textContent ?? '');
      tip.textContent = text;
    } else if (tip.getAttribute('data-orig')) {
      tip.textContent = tip.getAttribute('data-orig');
    }
  }

  show(side: 'left' | 'right', top: number, x: number) {
    this.side = side;
    this.el.classList.toggle('side-left', side === 'left');
    this.el.classList.toggle('side-right', side === 'right');
    this.el.style.top = `${top}px`;
    this.el.style.left = `${x}px`;
    this._visible = true;
    this.el.classList.add('show');
  }

  hide() {
    this._visible = false;
    this.el.classList.remove('show');
  }
}
