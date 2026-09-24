/**
 * アバターの見た目。顔のパーツは M2 でここに足していく。
 * いまは体の色だけを持ち、決まっていない人には名前から色を選ぶ。
 */
export interface AvatarConfig {
  version: 1;
  /** 体（服）の色。 */
  color: string;
}

export const avatarColors = [
  '#f28b82',
  '#fbbc04',
  '#fdd663',
  '#81c995',
  '#78d9ec',
  '#8ab4f8',
  '#c58af9',
  '#f6aea9',
  '#ff9e80',
  '#a7ffeb',
] as const;

/** 同じ人にはいつも同じ色を返す。 */
export function defaultAvatar(seed: string): AvatarConfig {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return { version: 1, color: avatarColors[hash % avatarColors.length]! };
}
