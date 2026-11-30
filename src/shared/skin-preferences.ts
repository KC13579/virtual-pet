import type { Settings, SkinExtra, SkinIdleBehavior, SkinInfo, SkinPreferences } from './types';

/** 每次展示或触发时解析，避免称呼更改后继续使用另一分支的动作/台词。 */
export function resolveSkinExtra(extra: SkinExtra, address: string): SkinExtra {
  const variant = extra.addressVariants?.[address as SkinPreferences['address']];
  if (!variant) return extra;
  return { ...extra, action: variant.action, bubble: variant.bubble ?? extra.bubble,
    label: variant.label ?? extra.label, icon: variant.icon ?? extra.icon };
}

export function resolveIdleBehavior(behavior: SkinIdleBehavior, address: string): SkinIdleBehavior {
  const variant = behavior.addressVariants?.[address as SkinPreferences['address']];
  return variant ? { ...behavior, action: variant.action, bubble: variant.bubble ?? behavior.bubble } : behavior;
}

/** 用稳定的皮肤标识保存偏好，皮肤文件夹移动后也能沿用。旧皮肤按路径区分。 */
export function preferenceKey(skin: SkinInfo) {
  return skin.preferenceKey || skin.id;
}

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop()?.toLowerCase();

/**
 * 找到设置里选中的皮肤。先按文件夹路径；路径失效（换了安装位置、改由用户文件夹提供等）或那份有错误时，
 * 按皮肤标识找；没有标识时（旧版本留下的设置、没写 preferenceKey 的皮肤）按文件夹名找，重名则不猜。
 */
export function resolveSkin(settings: Pick<Settings, 'skin' | 'skinKey'>, skins: SkinInfo[]): SkinInfo | null {
  const { skin: id, skinKey } = settings;
  if (!id || id === 'default') return null;
  const usable = skins.filter((s) => !s.errors.length);
  const exact = usable.find((s) => s.id === id);
  if (exact) return exact;
  if (skinKey && skinKey !== id) return usable.find((s) => preferenceKey(s) === skinKey) ?? null;
  const sameName = usable.filter((s) => folderName(s.id) === folderName(id));
  return sameName.length === 1 ? sameName[0] : null;
}

export function skinPreferences(settings: Settings, skin: SkinInfo): SkinPreferences {
  const saved = settings.skinPreferences?.[preferenceKey(skin)];
  return {
    address: saved?.address === '哥哥' || saved?.address === '姐姐' ? saved.address : skin.defaultAddress ?? '姐姐',
    form: skin.forms?.some((f) => f.id === saved?.form) ? saved!.form : skin.forms?.[0]?.id ?? '',
  };
}

export function withSkinPreferences(settings: Settings, skin: SkinInfo, patch: Partial<SkinPreferences>): Settings {
  return {
    ...settings,
    skinPreferences: {
      ...settings.skinPreferences,
      [preferenceKey(skin)]: { ...skinPreferences(settings, skin), ...patch },
    },
  };
}
