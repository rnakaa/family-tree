/**
 * 描くのが追いつくかの見張り。1コマごとに、前のコマからの間（ミリ秒）を渡す。
 *
 * 追いつかない（毎秒12コマに届かない）コマが続いたときだけ「遅い」とする。ほかの窓に隠れるなどして、
 * ブラウザが描く回数を減らしているあいだの長い間は、遅さではないので、数えずに区切り直す。
 */
export const PACE = {
  /** これより間のあいたコマを、遅いと数える。わざと毎秒30コマに落としたコマ（33ミリ秒）は数えない。 */
  late: 85,
  /** これより間があいたら、間引かれているか、裏に回っている。 */
  away: 500,
  /** 遅いコマがこれだけたまったら、画素を粗くする。 */
  lighten: 7,
  /** 粗くしたあとも、これだけたまったら、止める。 */
  stop: 13,
  /** 止めたあと、速さを見直すまで（ミリ秒）。戻してもまた止まるたびに、3倍に延ばす。 */
  retry: 5000,
  retryMax: 120_000,
  /** 見直すときに測るコマの数と、足りているとみなす間（ミリ秒）。 */
  probe: 12,
  smooth: 45,
} as const;

export type Verdict = 'fine' | 'lighten' | 'stop';

export function createPace() {
  let late = 0;
  let lightened = false;
  let retry: number = PACE.retry;
  let good = 0;
  let frames = 0;
  return {
    /** 動かしているあいだの1コマ。 */
    frame(passed: number, hidden: boolean): Verdict {
      if (hidden || passed > PACE.away) {
        late = 0;
        return 'fine';
      }
      late = passed > PACE.late ? late + 1 : Math.max(0, late - 1);
      if (!lightened && late >= PACE.lighten) {
        lightened = true;
        late = 0;
        return 'lighten';
      }
      return late >= PACE.stop ? 'stop' : 'fine';
    },
    /** 止めた。次に速さを見直すまでの間を返す。 */
    stopped(): number {
      const wait = retry;
      retry = Math.min(PACE.retryMax, retry * 3);
      late = 0;
      good = 0;
      frames = 0;
      return wait;
    },
    /** 止めた絵のまま描いて測る1コマ。測り終えたら、足りているかを返す。 */
    probe(passed: number, hidden: boolean): boolean | null {
      if (hidden || passed > PACE.away) {
        good = 0;
        frames = 0;
        return null;
      }
      frames += 1;
      if (passed < PACE.smooth) good += 1;
      if (frames < PACE.probe) return null;
      const enough = good >= PACE.probe - 2;
      good = 0;
      frames = 0;
      return enough;
    },
  };
}
