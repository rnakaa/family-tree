import { graphemes, UNSAFE_TEXT } from './bubble.js';

/**
 * おとものペット（rnakaa/family-tree#44）。1匹を連れて歩ける。あとをついてきて、止まると座ったり、
 * 毛づくろいしたり、あくびしたりする。ペットの位置はサーバーに送らず、持ち主の位置から、
 * それぞれの画面で同じ動きを作る。
 */

export const petSpecies = ['cat', 'dog', 'chick', 'rabbit', 'penguin', 'fox', 'dragon'] as const;
/** ねこ・いぬ・ひよこ・うさぎ・ペンギン・きつね（レア）・小さなドラゴン（エピック）。 */
export type PetSpecies = (typeof petSpecies)[number];

/** ペットの名前の長さ（見た目の文字数）。 */
export const PET_NAME_MAX = 10;

/** 連れて歩いているペット（名札の下に名前を出す）。 */
export interface PlayerPet {
  /** ペットの品物の id。 */
  item: string;
  species: PetSpecies;
  name: string | null;
}

/** なでる（ほかの人のペットを）。近くにいるときだけ。 */
export const PAT_REACH = 3.5;
/** 続けてなでられる間隔。 */
export const PAT_COOLDOWN_MS = 1500;

/** 名前を整える（改行・制御文字を取り、空白をまとめ、10字まで）。何も残らなければ null。 */
export function sanitizePetName(input: string): string | null {
  const cleaned = input.replace(UNSAFE_TEXT, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return graphemes(cleaned).slice(0, PET_NAME_MAX).join('').trim() || null;
}

export function isPetSpecies(value: string): value is PetSpecies {
  return (petSpecies as readonly string[]).includes(value);
}
