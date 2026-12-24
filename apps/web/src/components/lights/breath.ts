/**
 * そろって灯ったあとの、灯りのゆらぎ。点ごとに、ゆっくり明滅し、わずかに漂う。
 * となりの点とは関係なく、始まり・周期・暗さ・明るさを点ごとの乱数で決めるので、波や帯には見えない。
 *
 * ゆらぐのは扉の絵（家系図・大きな木・地球）だけで、文字（LedText）は動かさない。
 * 強さを変えたいときは、BREATH の数だけを変える。[a, b] は、点ごとに a〜b の中からばらばらに選ぶ。
 */
export const BREATH = {
  /** 明滅せず、ずっと灯ったままの点の割合。 */
  steady: 0.3,
  /** 明滅の1周期（秒）。 */
  period: [4, 10],
  /**
   * いちばん暗いときの明るさ（そろって灯ったときを1とする）。0.8 を下回ると、
   * 光で満ちた形の中で、点が抜けて見える。
   */
  dim: [0.8, 0.96],
  /** いちばん明るいときの明るさ。1 を超えると、白くまぶしくなる。 */
  bright: [1, 1.2],
  /** 細い線（1目の幅）の点は、これより暗くしない。線が切れて見えないように。 */
  thin: 0.88,
  /** 地球の明滅の強さ。陸の形と回る動きを見せたいので、絵より弱める（1で同じ）。 */
  globe: 0.6,

  /**
   * 漂う幅（目）。いまは漂わせない。目が4画素ほどと細かいので、わずかでもずらすと、
   * 格子が乱れて見える。動かすなら 0.08 まで。
   */
  sway: 0,
  /** 細い線の点が漂う幅の、ほかの点と比べた割合。 */
  thinSway: 0.4,
  /** 漂いの1周期（秒）。 */
  swayPeriod: [6, 12],

  /** そろって灯ってから、ゆらぎが満ちるまで（秒）。演出の終わりから、つなぎ目なく移る。 */
  rise: 3,
} as const;

type Range = readonly [number, number];

const TAU = Math.PI * 2;
const pick = ([from, to]: Range, h: number) => from + (to - from) * h;
/** 1つの乱数から、別の乱数を作る。 */
const again = (h: number, by: number) => (h * by) % 1;

/** 点の明るさ（1がそろって灯ったとき）。a・b・c は点ごとの乱数（0〜1）、thin は細い線の点か。 */
export function glowOf(a: number, b: number, c: number, thin: boolean, t: number): number {
  if (a < BREATH.steady) return 1;
  const low = Math.max(pick(BREATH.dim, again(a, 97)), thin ? BREATH.thin : 0);
  const high = pick(BREATH.bright, again(b, 89));
  return low + (high - low) * (0.5 + 0.5 * Math.sin(TAU * (t / pick(BREATH.period, b) + c)));
}

/** どれだけ漂っているか（-1〜1）。向きも速さも、点ごとに違う。 */
export function swayOf(a: number, b: number, c: number, thin: boolean, t: number): number {
  const turn = t / pick(BREATH.swayPeriod, again(a, 61)) + again(c, 83);
  return again(b, 53) * (thin ? BREATH.thinSway : 1) * Math.sin(TAU * turn);
}

/** そろって灯ってから since 秒たったときの、ゆらぎの満ち具合（0〜1）。 */
export function riseAt(since: number): number {
  const x = Math.min(1, Math.max(0, since / BREATH.rise));
  return x * x * (3 - 2 * x);
}

const float = (value: number) => value.toFixed(5);
const mix = ([from, to]: Range, h: string) => `mix(${float(from)}, ${float(to)}, ${h})`;

/** 上の3つと同じ式を、GPU で使うために書いたもの。h は乱数3つと、細い線の点なら1。 */
export const BREATH_GLSL = `
const float TAU = ${float(TAU)};
float glowOf(vec4 h, float t) {
  if (h.x < ${float(BREATH.steady)}) return 1.0;
  float low = max(${mix(BREATH.dim, 'fract(h.x * 97.0)')}, h.w * ${float(BREATH.thin)});
  float high = ${mix(BREATH.bright, 'fract(h.y * 89.0)')};
  return mix(low, high, 0.5 + 0.5 * sin(TAU * (t / ${mix(BREATH.period, 'h.y')} + h.z)));
}
float swayOf(vec4 h, float t) {
  float turn = t / ${mix(BREATH.swayPeriod, 'fract(h.x * 61.0)')} + fract(h.z * 83.0);
  return fract(h.y * 53.0) * mix(1.0, ${float(BREATH.thinSway)}, h.w) * sin(TAU * turn);
}
float riseAt(float since) { return smoothstep(0.0, ${float(BREATH.rise)}, since); }
`;
