import type { AnyAction } from './actions';

export interface Anchors {
  /** 气泡锚点（显示框内像素坐标） */
  bubble: { x: number; y: number; side: 'top' | 'left' | 'right' };
  /** 提醒牌文字中心 */
  sign: { x: number; y: number };
}

/** 渲染器统一接口：默认 SVG 猫和序列帧皮肤都实现它 */
export interface PetRenderer {
  readonly el: HTMLElement;
  /** 显示框尺寸（scale=1 时的 CSS 像素） */
  readonly width: number;
  readonly height: number;
  /** 探头时有多少像素藏到屏幕边缘外 */
  readonly peekOffset: number;
  has(action: AnyAction): boolean;
  /** 播放动作。单次动作返回时长（毫秒），循环动作返回 null */
  play(action: AnyAction): number | null;
  /** 眼睛看向 (-1..1, -1..1) */
  look(dx: number, dy: number): void;
  blink(): void;
  /** 点到了哪里 */
  hitZone(x: number, y: number): 'head' | 'body';
  /** 可点击的大致范围 */
  hitBox(): { x: number; y: number; w: number; h: number };
  anchors(): Anchors;
  /** 播放额外特效（爱心、星星），没有就忽略 */
  fx(kind: 'hearts' | 'sparkle'): void;
  /** 用户敲键盘 / 点鼠标时点亮叠加图（只有声明了 inputReactions 的皮肤会用到） */
  setInputLit?(kind: 'keyboard' | 'mouse', lit: boolean): void;
  /** 免打扰时停下所有定时器并释放图片；之后用 play() 恢复 */
  pause?(): void;
  destroy(): void;
}
