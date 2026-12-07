export interface Settings {
  name: string;
  /** 是否已完成首次起名 */
  named: boolean;
  scale: number;
  /** 喝水时提醒用户也喝水 */
  waterNudge: boolean;
  mealTimes: string[];
  /** 'default' 或序列帧皮肤的文件夹路径 */
  skin: string;
  /** 当前皮肤的 preferenceKey；文件夹位置变了时，用它找回同一个皮肤 */
  skinKey?: string;
  /** 提醒时总是同时发送系统通知 */
  alwaysNotify: boolean;
  /** 预留：声音开关（第一版不可用） */
  sound: boolean;
  /** 各皮肤独立保存的称呼和形态，以皮肤的 preferenceKey 为键 */
  skinPreferences: Record<string, SkinPreferences>;
}

export interface SkinPreferences {
  address: '哥哥' | '姐姐';
  form: string;
}

export type ReminderKind = 'once' | 'interval' | 'daily';

export interface Reminder {
  id: string;
  title: string;
  kind: ReminderKind;
  /** once / interval 用：分钟数 */
  minutes?: number;
  /** daily 用："HH:MM" */
  time?: string;
  enabled: boolean;
  /** 下次触发的时间戳（毫秒） */
  nextAt: number | null;
}

export interface PetState {
  /** 窗口位置（物理像素） */
  pos?: { x: number; y: number };
  /** 正在屏幕边缘探头 */
  hidden?: 'left' | 'right' | null;
  /** 探头前的位置，用来跳回去 */
  restorePos?: { x: number; y: number };
  lastDrinkAt?: number;
  /** 每个饭点最近一次处理的日期，例如 {"08:00": "2026-11-28"} */
  meals?: Record<string, string>;
}

export interface HitRect { x: number; y: number; w: number; h: number }

export interface SkinActionInfo {
  frames: string[];
  sheet: string | null;
  sheetFrames: number;
  fps: number | null;
  loop: boolean | null;
  /** 循环动作首次完整播放后，从第几帧（从 1 开始）开始重复；省略时整段循环 */
  loopFrom?: number | null;
  /** 待机变体被随机选中的权重（默认 1） */
  weight: number | null;
}

/** 同一入口按称呼选择的动作、台词和外观 */
export interface SkinAddressVariant {
  action: string;
  /** null 表示沿用基础配置；空数组表示不说话 */
  bubble: string[] | null;
  label: string | null;
  icon: string | null;
}
export type SkinAddressVariants = Partial<Record<SkinPreferences['address'], SkinAddressVariant>>;

/** 皮肤专属的互动 / 零食按钮 */
export interface SkinExtra {
  id: string;
  label: string;
  /** 图标的绝对路径，没有就用默认图标 */
  icon: string | null;
  action: string;
  bubble: string[];
  addressVariants?: SkinAddressVariants;
}

/** 用户敲键盘 / 点鼠标时，皮肤的反应 */
export interface InputReaction {
  /** 叠加在角色上的「发光」图片（绝对路径） */
  overlay: string | null;
  /** 输入期间循环播放的动作 */
  action: string | null;
  /** 停止输入后反应再保持多久（毫秒） */
  holdMs: number;
  /** 叠加图只在这些动作播放时显示（idle 包含所有待机变体） */
  showDuring: string[];
}
export type InputKind = 'keyboard' | 'mouse';

export type InputReactions = { keyboard: InputReaction | null; mouse: InputReaction | null };

export interface SkinForm {
  id: string;
  label: string;
  icon: string | null;
  /** 标准动作 → 这个形态的动作；未声明的动作共用皮肤的原始动作 */
  actions: Record<string, string>;
  inputReactions: InputReactions;
}

export interface SkinIdleBehavior {
  action: string;
  bubble: string[];
  weight: number;
  cooldownMs: number;
  addressVariants?: SkinAddressVariants;
}

export interface SkinInfo {
  id: string;
  dir: string;
  name: string;
  author: string | null;
  frameSize: [number, number];
  displayWidth: number;
  mirror: boolean;
  hitAreas: { head?: number[]; body?: number[]; peek?: number[] } | null;
  anchors: { bubble?: number[]; bubbleSide?: 'top' | 'left' | 'right'; sign?: number[] } | null;
  actions: Record<string, SkinActionInfo>;
  preview: string | null;
  errors: string[];
  warnings: string[];
  interactions: SkinExtra[];
  snacks: SkinExtra[];
  hideDefaultSnacks: boolean;
  inputReactions: InputReactions;
  preferenceKey: string;
  ownerAddress: boolean;
  defaultAddress: '哥哥' | '姐姐';
  forms: SkinForm[];
  idleBehaviors: SkinIdleBehavior[];
}

export interface AppInfo { debug: boolean; version: string; platform: string; data_dir: string }
