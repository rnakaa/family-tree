/**
 * 端末に合わせて、描く重さを上げ下げする段取り。
 * 初めの段階（quality.ts）は端末の種類から決めるので、同じ「PC」でも遅い物があり、画面の大きさもまちまち。
 * 控えめな細かさ（START）から始め、なめらかに動いていれば1段ずつ細かくし、2秒続けて遅ければ1段ずつ軽くする。
 * 一度軽くしたら、もう上げない（画質が行ったり来たりするため）。
 */
export interface Pace {
  /** 描く点の数の上限。大きな画面ほど、細かさを抑えることになる。 */
  pixels: number;
  /** 端末の細かさに、さらに掛ける倍率。 */
  scale: number;
  /** 影を何こまに1回描くか。 */
  shadowEvery: number;
  /** 草の量。 */
  grass: number;
}

export const paces: readonly Pace[] = [
  { pixels: 9e6, scale: 1, shadowEvery: 2, grass: 1 },
  { pixels: 4.2e6, scale: 1, shadowEvery: 2, grass: 1 },
  { pixels: 2.1e6, scale: 1, shadowEvery: 2, grass: 1 },
  { pixels: 2.1e6, scale: 0.8, shadowEvery: 3, grass: 0.7 },
  { pixels: 2.1e6, scale: 0.64, shadowEvery: 4, grass: 0.45 },
  { pixels: 2.1e6, scale: 0.5, shadowEvery: 6, grass: 0.25 },
];

/** 始める段：フルHDの画面1枚分。それより小さい画面では、上の段と同じ絵になる。 */
export const START = 2;

/** 画面の1点を、何点で描くか。width と height は CSS の大きさ、native は端末の細かさ。 */
export function pixelRatio(pace: Pace, width: number, height: number, native: number): number {
  const room = Math.sqrt(pace.pixels / Math.max(1, width * height));
  return Math.max(0.5, Math.min(native, room) * pace.scale);
}

/** これより遅い（1秒に42こま未満）こまが続いたら、軽くする。 */
const SLOW = 1 / 42;
/** これより速ければ、余裕があるとみる。 */
const SMOOTH = 1 / 55;
const WINDOW = 2;

/** こまの長さを足していき、2秒ごとに、遅い・余裕がある、を返す。 */
export class PaceMeter {
  private time = 0;
  private frames = 0;

  add(dt: number): 'slow' | 'smooth' | null {
    // 別のタブを見ていたあとや、読み込みの引っかかりは、数えない。
    if (dt <= 0 || dt > 0.4) return this.reset();
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return null;
    const mean = this.time / this.frames;
    this.reset();
    return mean > SLOW ? 'slow' : mean < SMOOTH ? 'smooth' : null;
  }

  reset(): null {
    this.time = 0;
    this.frames = 0;
    return null;
  }
}

/** いまの段と、上げてよい限り（遅かった段より上へは戻らない）。 */
export interface PaceState {
  step: number;
  best: number;
}

export function nextPace(state: PaceState, verdict: 'slow' | 'smooth'): PaceState {
  if (verdict === 'slow') {
    const step = Math.min(paces.length - 1, state.step + 1);
    return { step, best: step };
  }
  return state.step > state.best ? { ...state, step: state.step - 1 } : state;
}
