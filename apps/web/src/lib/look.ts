import { useDarkTheme } from './media';

/**
 * 見た目。ダークモードは「灯り」（夜に小さな灯りが集まる演出）、ライトモードはいままでの見た目。
 * 地図は、どちらのテーマでもいつも「灯り」（lib/display-settings.ts の mapNight）。
 * 見た目を変えるときは、テーマ（lib/display-settings.ts）を変える。
 */
export type Look = 'lights' | 'classic';

export function useLook(): Look {
  return useDarkTheme() ? 'lights' : 'classic';
}

/** `?led=all` を付けて開くと、小さい文字まで灯りの粒で描く（読みやすさを見比べるため）。 */
export const ledAll =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('led') === 'all';
