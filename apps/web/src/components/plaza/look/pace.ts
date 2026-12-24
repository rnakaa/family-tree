/**
 * 端末に合わせて、描く重さを下げる段取り。
 * 初めの段階（quality.ts）は端末の種類から決めるので、同じ「PC」でも遅い物がある。
 * 実際のこま送りを見て、2秒続けて遅ければ、1段ずつ軽くする（上げ直しはしない。画質が行ったり来たりするため）。
 */
export interface Pace {
  /** 画面の細かさの上限（1 = 画面の1点を1点で描く）。 */
  dpr: number;
  /** 影を何こまに1回描くか。 */
  shadowEvery: number;
  /** 草の量。 */
  grass: number;
}

export const paces: readonly Pace[] = [
  { dpr: 2, shadowEvery: 2, grass: 1 },
  { dpr: 1, shadowEvery: 3, grass: 0.7 },
  { dpr: 0.8, shadowEvery: 4, grass: 0.45 },
  { dpr: 0.62, shadowEvery: 6, grass: 0.25 },
];

/** これより遅い（1秒に42こま未満）こまが続いたら、軽くする。 */
const SLOW = 1 / 42;
const WINDOW = 2;

/** こまの長さを足していき、軽くするべき時に true を返す。 */
export class PaceMeter {
  private time = 0;
  private frames = 0;

  add(dt: number): boolean {
    // 別のタブを見ていたあとや、読み込みの引っかかりは、数えない。
    if (dt <= 0 || dt > 0.4) return this.reset();
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return false;
    const slow = this.time / this.frames > SLOW;
    this.reset();
    return slow;
  }

  reset(): false {
    this.time = 0;
    this.frames = 0;
    return false;
  }
}
