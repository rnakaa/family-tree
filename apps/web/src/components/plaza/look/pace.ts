/**
 * 端末に合わせて、描く重さを上げ下げする段取り。
 * 初めの段階（quality.ts）は端末の種類から決めるので、同じ「PC」でも遅い物があり、画面の大きさもまちまち。
 * 控えめな細かさ（START）から始め、6秒続けて1こまも落とさなければ1段ずつ細かくし、2秒続けて遅ければ1段ずつ軽くする。
 * 画面の書きかえより速くは動かないので、余裕の量は、細かくしてみるまで分からない。細かくして55こまを切ったら、
 * 1秒で戻し、しばらく試さない。始めの段より軽くしたら、もう上げない（画質が行ったり来たりするため）。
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
/** 始めの段より細かくしているあいだは、わずかでも遅れたら（55こま未満）、元の細かさに戻す。 */
const SLIPPING = 1 / 55;
/** 1こまも落とさずに描けていれば、余裕があるとみる。 */
const SMOOTH = 1 / 58.5;
const WINDOW = 2;
/** 細かくしたあとは、短い間で見て、すぐ戻す。 */
const RAISED_WINDOW = 1;
/** なめらかな間が、続けてこの数だけあったら、1段細かくしてよい。 */
const STREAK = 3;

/** こまの長さを足していき、遅い・余裕がある、を返す。raised は、始めの段より細かくしているか。 */
export class PaceMeter {
  private time = 0;
  private frames = 0;
  private streak = 0;

  add(dt: number, raised = false): 'slow' | 'smooth' | null {
    // 別のタブを見ていたあとや、読み込みの引っかかりは、数えない。
    if (dt <= 0 || dt > 0.4) return this.reset();
    // 1度きりの引っかかりだけで、細かさを戻さない。
    this.time += raised ? Math.min(dt, 0.05) : dt;
    this.frames++;
    if (this.time < (raised ? RAISED_WINDOW : WINDOW)) return null;
    const mean = this.time / this.frames;
    this.time = 0;
    this.frames = 0;
    if (mean > (raised ? SLIPPING : SLOW)) {
      this.streak = 0;
      return 'slow';
    }
    this.streak = mean < SMOOTH ? this.streak + 1 : 0;
    if (this.streak < STREAK * (raised ? WINDOW / RAISED_WINDOW : 1)) return null;
    this.streak = 0;
    return 'smooth';
  }

  reset(): null {
    this.time = 0;
    this.frames = 0;
    this.streak = 0;
    return null;
  }
}

/** 細かくして遅くなったあと、次に試すまでの長さ（秒）。戻すたびに、3倍ずつ長くする。 */
const REST = 60;

export interface PaceState {
  step: number;
  /** 上げてよい限り（始めの段でも遅かった端末は、もう上げない）。 */
  best: number;
  /** この時刻（秒）までは、上げない。 */
  restUntil: number;
  /** 細かくして、戻した回数。 */
  falls: number;
}

export const firstPace: PaceState = { step: START, best: 0, restUntil: 0, falls: 0 };

export function nextPace(state: PaceState, verdict: 'slow' | 'smooth', now: number): PaceState {
  if (verdict === 'slow') {
    if (state.step < START)
      return {
        ...state,
        step: state.step + 1,
        restUntil: now + REST * 3 ** state.falls,
        falls: state.falls + 1,
      };
    const step = Math.min(paces.length - 1, state.step + 1);
    return { ...state, step, best: step };
  }
  return state.step > state.best && now >= state.restUntil
    ? { ...state, step: state.step - 1 }
    : state;
}
