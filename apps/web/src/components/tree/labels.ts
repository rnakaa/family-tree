import type { TreePerson } from '@family-tree/shared/pure';
import { defaultLayoutOptions } from '@family-tree/tree-layout';
import { type DisplayContext, lifeSpan, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';

const { iconDiameter: ICON, nodeWidth: WIDTH } = defaultLayoutOptions;
/** これ以上に拡大していれば、写真・名前・生没年を全部出す。 */
export const FULL_ZOOM = 0.45;
/** これ以上なら、写真と名前（大きめの文字）。もっと遠くでは点。 */
export const NAME_ZOOM = 0.2;
/** PersonNode の名前と生没年の寸法（mt-3、行の高さ1.5、mt-1、leading-none）。 */
const NAME_GAP = 12;
const LINE = 1.5;
const NEAR = 15;
const FAR = 20;
const YEARS = 16;

/** 実際の書体（ロシア語の画面では、幅の広い書体になる）で測った文字の幅。文字の高さを1とする。 */
const WIDTHS = new Map(
  (
    [
      [0.34, ".,'’·ijl"],
      [0.28, ' '],
      [0.38, 'ft-'],
      [0.51, 'гзrs'],
      [0.57, 'еёсьэcevyz'],
      [0.59, 'авухoxa'],
      [0.63, 'бкотчяbdgkpqu'],
      [0.67, 'длръnh'],
      [0.73, 'ийнпц'],
      [0.83, 'мфw'],
      [0.88, 'жыюИНПЦ'],
      [0.98, 'шщm'],
      [1.05, 'MWМЖ'],
      [1.18, 'ШЩЮ'],
    ] as const
  ).flatMap(([width, chars]) => [...chars].map((char) => [char, width] as const)),
);

function widthOf(char: string): number {
  const known = WIDTHS.get(char);
  if (known) return known;
  if (/[\u2e80-\ud7ff\uf900-\ufaff\uff00-\uffef]/.test(char)) return 1.01;
  return /\p{Lu}/u.test(char) ? 0.81 : 0.65;
}

/** 幅 room（文字の高さの倍数）に収めるときの行数。 */
export function lineCount(text: string, room: number): number {
  // 日本語はどの文字のあとでも、ほかは空白とハイフンで折り返す。
  const words = text.match(
    /[\u2e80-\ud7ff\uf900-\ufaff\uff00-\uffef]|\s+|[^\s\u2e80-\ud7ff\uf900-\ufaff\uff00-\uffef-]+-?|-/g,
  );
  let lines = 1;
  let used = 0;
  for (const word of words ?? []) {
    const width = [...word].reduce((sum, char) => sum + widthOf(char), 0);
    if (used + width <= room) {
      used += width;
      continue;
    }
    if (/^\s/.test(word)) continue; // 行の終わりの空白は、はみ出してよい
    if (used > 0) lines++;
    used = 0;
    // 1行に入らない長い言葉は、途中で折れる。
    for (const char of word) {
      if (used + widthOf(char) > room) {
        lines++;
        used = 0;
      }
      used += widthOf(char);
    }
  }
  return lines;
}

/** アイコンの上端から、名前と生没年の下端までの高さ。 */
export interface LabelBottom {
  /** 近くで見るとき（生没年つき）。 */
  near: number;
  /** 少し離れたとき（文字が大きく、生没年は出ない）。 */
  far: number;
}

/** scale は文字の大きさの設定ぶんの倍率（丸と箱の幅は変わらない）。 */
export function labelBottom(name: string, years: string, scale = 1): LabelBottom {
  const bottom = (size: number, rest: number) =>
    ICON + (NAME_GAP + lineCount(name, WIDTH / (size * scale)) * size * LINE + rest) * scale;
  return { near: bottom(NEAR, years ? YEARS : 0), far: bottom(FAR, 0) };
}

export type LabelBottoms = Record<string, LabelBottom>;

/** 全員ぶんの名前の下端。片親の線を、名前の下から出すのに使う。 */
export function labelBottoms(
  persons: TreePerson[],
  context: DisplayContext,
  scale: number,
): LabelBottoms {
  return Object.fromEntries(
    persons.map((person) => [
      person.id,
      labelBottom(
        nameOf(person, context) || m.unnamed(),
        lifeSpan(person.birthYear, person.deathYear, person.isLiving),
        scale,
      ),
    ]),
  );
}

/** 配置の計算に渡す高さ。どの拡大率でも足りるよう、下まで来るほうを使う。 */
export const reserved = (labels: LabelBottoms): Record<string, number> =>
  Object.fromEntries(
    Object.entries(labels).map(([id, { near, far }]) => [id, Math.ceil(Math.max(near, far))]),
  );
