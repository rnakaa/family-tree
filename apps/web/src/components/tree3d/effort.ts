/**
 * 端末に合わせて、描く量を決める。追いつかなければ1段ずつ軽くする。
 * lights/pace.ts は「毎秒12コマに届かないときに止める」見張りなので、ここでは、
 * もっと手前（毎秒48コマ）で気づき、止めずに軽くしていく。
 */
export interface Effort {
  /** 画素の細かさの上限と、粒の割合。 */
  ratio: number;
  grains: number;
  /** 霞と、ぼけた大きな玉を描くか。 */
  haze: boolean;
}

export const EFFORTS: readonly Effort[] = [
  { ratio: 2, grains: 1, haze: true },
  { ratio: 1.5, grains: 0.8, haze: true },
  { ratio: 1.25, grains: 0.6, haze: true },
  { ratio: 1, grains: 0.45, haze: true },
  { ratio: 0.75, grains: 0.35, haze: false },
  { ratio: 0.5, grains: 0.25, haze: false },
];

export function firstEffort(device: { slow: boolean; coarse: boolean; cores: number }): number {
  if (device.slow) return 4;
  return device.coarse || device.cores < 4 ? 1 : 0;
}

export const WATCH = {
  /** 1回の見きわめに使うコマの数。 */
  frames: 40,
  /** 真ん中のコマの間がこれを超えたら（ミリ秒）、1段軽くする。2倍を超えたら2段。 */
  late: 21,
  /** これより間のあいたコマは、裏に回っていたとみなして数えない。 */
  away: 400,
  /** 軽くしても、間がこの割合より縮まらなければ、描く量のせいではない（省電力の30コマなど）。 */
  gain: 0.92,
} as const;

/** 全力で描いているあいだの、コマの間（ミリ秒）を渡す。段を変えるときだけ、新しい段を返す。 */
export function createWatch(first: number, last = EFFORTS.length - 1) {
  let level = first;
  let gaps: number[] = [];
  let tried: { from: number; median: number } | null = null;
  let useless = 0;
  let done = false;
  return {
    level: () => level,
    frame(gap: number): number | null {
      if (done || gap > WATCH.away) return null;
      gaps.push(gap);
      if (gaps.length < WATCH.frames) return null;
      const median = gaps.sort((a, b) => a - b)[gaps.length >> 1]!;
      gaps = [];
      if (tried && median > tried.median * WATCH.gain) {
        // 2回続けて効かなければ、もとの細かさに戻して、あきらめる。
        useless += 1;
        if (useless >= 2) {
          done = true;
          level = tried.from;
          return level;
        }
      } else if (tried) {
        useless = 0;
        tried = null;
      }
      if (median <= WATCH.late || level >= last) return null;
      tried = { from: tried?.from ?? level, median };
      level = Math.min(last, level + (median > WATCH.late * 2 ? 2 : 1));
      return level;
    },
  };
}
