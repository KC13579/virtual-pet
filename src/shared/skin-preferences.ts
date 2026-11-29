import type { Settings, SkinInfo, SkinPreferences } from './types';

/** 用稳定的皮肤标识保存偏好，皮肤文件夹移动后也能沿用。旧皮肤按路径区分。 */
export function preferenceKey(skin: SkinInfo) {
  return skin.preferenceKey || skin.id;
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
