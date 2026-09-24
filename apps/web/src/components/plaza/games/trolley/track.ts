import { trolley } from '@family-tree/plaza';

/**
 * トロッコの線路の形と、場面ごとの動き（画面だけで計算する）。
 * トロッコはいつも z=0 の近くにいて、坑道の方が後ろ（+z）へ流れていく。前は -z。
 */

/** 分かれ道が、問題が出たときにどれだけ先にあるか。締め切りでちょうど足元に来る。 */
export const FORK_AHEAD = 40;
/** 走る速さ（m/秒）。 */
export const SPEED = FORK_AHEAD / (trolley.ANSWER_MS / 1000);
/** 分かれた線路が、いちばん離れるときの横の幅。 */
export const BRANCH_WIDTH = 4;
/** 分かれてから、また1本に戻るまでの長さ。 */
export const BYPASS_LENGTH = 16;
/** 分かれ道の真ん中の岩（分かれ道からの距離と大きさ）。 */
export const BOULDER_AT = 5.2;
export const BOULDER_RADIUS = 1.9;
/** 間違えた線路が途切れるところ。 */
export const BREAK_AT = 6.5;
export const MAGMA_Y = -3.2;
export const RAIL_GAUGE = 0.55;

/** 分かれ道から d 進んだところで、線路がどれだけ横にずれているか（0〜1）。 */
export function bypass(d: number): number {
  if (d <= 0 || d >= BYPASS_LENGTH) return 0;
  return (1 - Math.cos((2 * Math.PI * d) / BYPASS_LENGTH)) / 2;
}

/** その地点での線路の向き（進む向きに対する横の傾き）。 */
export function bypassSlope(d: number): number {
  if (d <= 0 || d >= BYPASS_LENGTH) return 0;
  return (Math.PI / BYPASS_LENGTH) * Math.sin((2 * Math.PI * d) / BYPASS_LENGTH);
}

export function sideSign(side: trolley.Side): number {
  return side === 'left' ? -1 : 1;
}

/** 岩の手前でぶつかるまでに進める距離。 */
export const CRASH_AT = BOULDER_AT - BOULDER_RADIUS - 0.9;

/** 締め切りのあと（resolve）の t 秒で、分かれ道からどれだけ進んだか。ぶつかったら止まる。 */
export function resolveDistance(t: number, outcome: trolley.Outcome): number {
  const d = SPEED * t;
  if (outcome === 'tie' || outcome === 'none') return Math.min(d, CRASH_AT);
  return d;
}
