// 标准动作名与回退规则（与 SKIN_GUIDE.md 保持一致）

export type ActionName =
  | 'idle' | 'blink' | 'tail' | 'stretch' | 'groom' | 'yawn' | 'loaf' | 'tilt' | 'chase_tail'
  | 'sleep' | 'wake' | 'pat_head' | 'poke_body' | 'angry' | 'lifted'
  | 'eat_meal' | 'drink' | 'snack' | 'snack_fish' | 'snack_stick' | 'snack_cookie' | 'full'
  | 'remind' | 'peek' | 'peek_retreat' | 'wave_bye' | 'run' | 'jump_back' | 'talk';

/** 标准动作名，或皮肤自定义的动作名（专属互动 / 零食） */
export type AnyAction = ActionName | (string & {});

/** 缺少某动作时依次尝试的替代动作，最终都会落到 idle */
export const FALLBACK: Partial<Record<ActionName, ActionName[]>> = {
  snack_fish: ['snack'],
  snack_stick: ['snack'],
  snack_cookie: ['snack'],
  run: ['lifted'],
  peek_retreat: ['peek'],
  jump_back: [],
  wake: [],
};

export function resolveAction(name: AnyAction, has: (a: AnyAction) => boolean): AnyAction {
  if (has(name)) return name;
  for (const alt of FALLBACK[name as ActionName] ?? []) if (has(alt)) return alt;
  return 'idle';
}

/** 动作优先级：数字越大越优先，高优先级可以打断低优先级 */
export const PRIORITY = {
  drag: 100,
  exit: 90,
  remind: 80,
  routine: 60,
  snack: 50,
  interact: 40,
  wake: 30,
  idle: 20,
} as const;
