// 声音接口（预留）。第一版是空实现：所有动作触发点都已经调用 audio.play，
// 以后只需在这里实现播放逻辑，并在 skin.json 的 "sounds" 中配置音频文件即可。

export type SoundEvent = 'meow' | 'eat' | 'drink' | 'remind' | 'purr' | 'bye' | 'angry' | 'snack';

export interface AudioService {
  play(event: SoundEvent): void;
  setEnabled(enabled: boolean): void;
}

class SilentAudio implements AudioService {
  play(_event: SoundEvent): void {
    /* 第一版不播放声音 */
  }
  setEnabled(_enabled: boolean): void {}
}

export const audio: AudioService = new SilentAudio();
