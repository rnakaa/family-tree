import { seededRandom } from './random.js';
import { emptyOutfit, normalizeOutfit, type Outfit } from './wardrobe.js';

/**
 * アバターの見た目。パーツは番号で持ち、形や色は画面の側が番号から描く。
 * サーバーは番号が範囲内かだけを確かめる（normalizeAvatar）。
 */

/** 各パーツの種類の数（番号は 0 から）。 */
export const partCounts = {
  /** 輪郭 */
  face: 12,
  /** 肌の色 */
  skin: 12,
  /** 髪型 */
  hair: 36,
  hairColor: 16,
  /** 眉 */
  brows: 30,
  /** 目 */
  eyes: 40,
  eyeColor: 10,
  /** 鼻 */
  nose: 20,
  /** 口 */
  mouth: 36,
  /** ほっぺ */
  cheeks: 10,
  /** ひげ（0 はなし） */
  beard: 12,
  /** ほくろ・そばかす・ばんそうこう（0 はなし） */
  mark: 12,
  /** メガネ（0 はなし） */
  glasses: 16,
  glassesColor: 10,
  /** 好きな色（服の色） */
  color: 12,
} as const;

export type PartKey = keyof typeof partCounts;
export const partKeys = Object.keys(partCounts) as PartKey[];

/** 位置や大きさの微調整（-10〜10）。 */
export const adjustKeys = [
  'eyeY',
  'eyeGap',
  'eyeSize',
  'eyeTilt',
  'browY',
  'browGap',
  'noseY',
  'noseSize',
  'mouthY',
  'mouthSize',
] as const;
export type AdjustKey = (typeof adjustKeys)[number];
export const ADJUST_RANGE = 10;

export interface AvatarConfig {
  version: 2;
  parts: Record<PartKey, number>;
  adjust: Record<AdjustKey, number>;
  /** 背の高さと体つき（0〜100）。 */
  body: { height: number; build: number };
  /** 着ているもの（きせかえ M7）。 */
  outfit: Outfit;
}

export const skinColors = [
  '#ffe8d9',
  '#ffdcc6',
  '#f8cfb0',
  '#f1c29c',
  '#e8b48a',
  '#dba275',
  '#c98f62',
  '#b37a50',
  '#9a6541',
  '#7f5234',
  '#653f27',
  '#4d2f1d',
] as const;

export const hairColors = [
  '#2b2226',
  '#4a3024',
  '#6b4430',
  '#8a5433',
  '#a8743f',
  '#e0bb6a',
  '#f0e2b6',
  '#c8612f',
  '#a5322f',
  '#9a9a9a',
  '#eeeeee',
  '#f29bb8',
  '#b79be6',
  '#6f9de0',
  '#7fd1b9',
  '#5b8a4a',
] as const;

export const eyeColors = [
  '#2b2233',
  '#4a3527',
  '#7a5230',
  '#3f6fb5',
  '#4f8f6a',
  '#7d7f90',
  '#6b4fb3',
  '#b0473a',
  '#2f8f95',
  '#a67c2d',
] as const;

export const glassesColors = [
  '#2b2233',
  '#6b4430',
  '#b08a3e',
  '#c0c4cc',
  '#d9534f',
  '#f29bb8',
  '#3f6fb5',
  '#4f8f6a',
  '#8e5fd1',
  '#ffffff',
] as const;

export const clothesColors = [
  '#f28b82',
  '#ff9e80',
  '#fbbc04',
  '#fdd663',
  '#81c995',
  '#a7e3c1',
  '#78d9ec',
  '#8ab4f8',
  '#c58af9',
  '#f6aea9',
  '#f5f0e6',
  '#5f6b8a',
] as const;

/** 服の色（名前札のそばの印などにも使う）。 */
export function avatarColor(config: AvatarConfig): string {
  return clothesColors[config.parts.color] ?? clothesColors[0];
}

function zeros<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function pick(random: () => number, list: readonly number[]): number {
  return list[Math.floor(random() * list.length)]!;
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index);
}

/**
 * 「おまかせ」。どれを引いてもかわいく見えるよう、ひげやメガネは控えめな確率にする。
 */
export function randomAvatar(random: () => number = Math.random): AvatarConfig {
  const parts = zeros(partKeys);
  for (const key of partKeys) parts[key] = Math.floor(random() * partCounts[key]);
  parts.beard = random() < 0.15 ? 1 + Math.floor(random() * (partCounts.beard - 1)) : 0;
  parts.glasses = random() < 0.22 ? 1 + Math.floor(random() * (partCounts.glasses - 1)) : 0;
  parts.mark = random() < 0.2 ? 1 + Math.floor(random() * (partCounts.mark - 1)) : 0;
  // 髪の色は、半分くらいは自然な色から選ぶ。
  if (random() < 0.55) parts.hairColor = pick(random, [0, 1, 2, 3, 4, 5, 9]);
  return {
    version: 2,
    parts,
    adjust: zeros(adjustKeys),
    body: { height: 35 + Math.floor(random() * 30), build: 35 + Math.floor(random() * 30) },
    outfit: emptyOutfit(),
  };
}

/** まだ作っていない人の見た目。同じ人にはいつも同じ顔を返す。 */
export function defaultAvatar(seed: string): AvatarConfig {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const random = seededRandom(hash);
  const avatar = randomAvatar(random);
  avatar.parts.beard = 0;
  avatar.parts.glasses = 0;
  avatar.parts.mark = 0;
  avatar.parts.skin = pick(random, range(6));
  avatar.parts.hairColor = pick(random, [0, 1, 2, 3, 4]);
  return avatar;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * 届いた見た目を、範囲内の正しい形に直す。知らない項目は捨て、足りない項目は既定で埋める。
 * 以前の形（体の色だけ）が来ても受け付ける。
 */
export function normalizeAvatar(input: unknown, fallback?: AvatarConfig): AvatarConfig {
  const base = fallback ?? defaultAvatar('');
  const source = (typeof input === 'object' && input !== null ? input : {}) as {
    parts?: Record<string, unknown>;
    adjust?: Record<string, unknown>;
    body?: Record<string, unknown>;
    outfit?: unknown;
  };
  const parts = zeros(partKeys);
  for (const key of partKeys) {
    parts[key] = clampInt(source.parts?.[key], 0, partCounts[key] - 1, base.parts[key]);
  }
  const adjust = zeros(adjustKeys);
  for (const key of adjustKeys) {
    adjust[key] = clampInt(source.adjust?.[key], -ADJUST_RANGE, ADJUST_RANGE, base.adjust[key]);
  }
  return {
    version: 2,
    parts,
    adjust,
    body: {
      height: clampInt(source.body?.height, 0, 100, base.body.height),
      build: clampInt(source.body?.build, 0, 100, base.body.build),
    },
    outfit: source.outfit === undefined ? { ...base.outfit } : normalizeOutfit(source.outfit),
  };
}

/** 見た目が同じかどうか（描き直しを省くのに使う）。 */
export function avatarKey(config: AvatarConfig): string {
  return JSON.stringify([config.parts, config.adjust, config.body, config.outfit]);
}
