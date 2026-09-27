import type { Season } from './decor.js';

/**
 * ひろば全体にかかる効き目（rnakaa/family-tree#28）。景色チケット・お天気玉など、特別な品を使うとかかる。
 * 全員にかかる効き目は、同時に1つだけ。ほかは順番待ちになり、前のが終わると次が始まる。
 */

/** 景色チケットで選べる景色。 */
export const sceneryVariants = [
  'yozakura',
  'snow-country',
  'island',
  'momiji',
  'starry',
  'lantern',
] as const;
export type SceneryVariant = (typeof sceneryVariants)[number];

/** お天気玉で選べるお天気。 */
export const weatherVariants = ['rain', 'snow', 'rainbow'] as const;
export type WeatherVariant = (typeof weatherVariants)[number];

export type WorldEffectKind = 'scenery' | 'weather';

/**
 * 景色ごとの見た目。今の季節の飾りと同じしくみで、季節と夕方（夜）を差しかえる。
 * 細かい見た目（南の島のヤシの木など）は #54 で足す。
 */
export const sceneryLook: Record<SceneryVariant, { season: Season; evening: boolean }> = {
  yozakura: { season: 'spring', evening: true },
  'snow-country': { season: 'winter', evening: false },
  island: { season: 'summer', evening: false },
  momiji: { season: 'autumn', evening: false },
  starry: { season: 'winter', evening: true },
  lantern: { season: 'summer', evening: true },
};

/** ひろば全体にかかっている（かかる予定の）効き目。 */
export interface WorldEffect {
  id: string;
  kind: WorldEffectKind;
  variant: string;
  /** 使った人（アカウントが消えていたら null）。 */
  by: { id: string; name: string } | null;
  startsAt: string;
  endsAt: string;
}

/** その種類の効き目で、選べるものか。 */
export function validVariant(kind: WorldEffectKind, variant: string): boolean {
  return kind === 'scenery'
    ? (sceneryVariants as readonly string[]).includes(variant)
    : (weatherVariants as readonly string[]).includes(variant);
}
