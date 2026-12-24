import { hash } from '../lights/lattice';
import { LED_GATHER } from '../lights/led-draw';

/**
 * 地図の地名。散らばった光の点が、横へ流れながら集まって文字になり、消えるときは短くほどける。
 * 集まり方は、ログイン画面の題字や見出し（lights/led-draw.ts の drawLed）と同じ式。
 *
 * 画面のキャンバスへ点を直接描くのは、動いているあいだだけ。そろったら、作っておいた1枚の絵を貼る。
 * そろった文字は明滅も漂いもしない。点の明るさは、点ごとに少しだけ違う、変わらない値にする。
 */
export interface PlaceNamePlan {
  /** 文字そのものの幅（CSS の画素）。絵には、まわりににじみの余白がつく。 */
  width: number;
  /** 絵の大きさ（キャンバスの画素）。 */
  wide: number;
  tall: number;
  /** 点の間隔と、点の大きさ（キャンバスの画素）。すき間からは、字のかたちの光が見える。 */
  cell: number;
  core: number;
  warm: boolean;
  /** 点ひとつにつき、x・y（目）・乱数・明るさの段。明るさの段の順に並べてある。 */
  dots: Float32Array;
  /** 点の後ろの、文字のかたちの光と暗いふち。 */
  fill: HTMLCanvasElement;
  /** そろった絵。 */
  whole: HTMLCanvasElement;
}

const DOT = 4;

/** 隠れていた地名がまた出るときに集まる秒数と、消えるときにほどける秒数。 */
export const NAME_RETURN = 0.4;
export const NAME_UNTIE = 0.3;

/** そろった点の明るさ（1がふつう）。暗い点は作らない。 */
export const NAME_TONES = [0.8, 0.86, 0.92, 0.98, 1.04, 1.1] as const;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/** 明るさの段の色。1を超えるぶんは、白に近づける。 */
export function toneColor([r, g, b]: readonly number[], tone: number): string {
  const part = (value: number) =>
    Math.round(tone <= 1 ? value * tone : value + (255 - value) * (tone - 1) * 5);
  return `rgb(${part(r!)},${part(g!)},${part(b!)})`;
}

const palette = (base: readonly number[]) => NAME_TONES.map((tone) => toneColor(base, tone));
const WARM = { far: '#a88c84', near: '#fff0c8', tones: palette([255, 240, 191]) };
const MOON = { far: '#848fa8', near: '#e4ecff', tones: palette([222, 233, 255]) };

export const nameFont = (size: number) =>
  `700 ${size}px "Noto Sans JP", "Noto Sans CJK JP", "Inter", system-ui, sans-serif`;

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // GPU に頼むと、地球儀を描いている最中は順番待ちで画面が止まる。小さな絵なので、計算で描く。
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true }) };
}

/** 地名を点の並びにして、そろった絵も作っておく。 */
export function planName(
  text: string,
  size: number,
  ratio: number,
  warm: boolean,
): PlaceNamePlan | undefined {
  const font = nameFont(size);
  const ruler = sheet(1, 1).ctx;
  if (!ruler) return undefined;
  ruler.font = font;
  ruler.letterSpacing = '0.06em';
  const width = ruler.measureText(text).width;
  const pad = size * 0.6;
  const wide = Math.ceil((width + pad * 2) * ratio);
  const tall = Math.ceil((size * 1.3 + pad * 2) * ratio);
  const mask = sheet(wide, tall);
  const fill = sheet(wide, tall);
  const whole = sheet(wide, tall);
  if (!mask.ctx || !fill.ctx || !whole.ctx) return undefined;
  for (const ctx of [mask.ctx, fill.ctx]) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = font;
    ctx.letterSpacing = '0.06em';
    ctx.textBaseline = 'middle';
  }
  const middle = tall / ratio / 2;
  mask.ctx.fillText(text, pad, middle);

  // 地図の灯りの上でも読めるよう、まず暗いふちを敷き、その上ににじみと文字のかたちを置く。
  const paint = fill.ctx;
  paint.lineJoin = 'round';
  paint.lineWidth = 5;
  paint.strokeStyle = 'rgba(8,4,2,0.72)';
  paint.strokeText(text, pad, middle);
  // 題字（LedText）と同じ、濃い橙に満ちた字に、クリーム色の粒を並べる。
  // 点が細かい大きさでは粒の占める広さが減るので、そのぶん、かたちの光を明るくしてそろえる。
  const cell = Math.max(2, Math.round((size * ratio) / 13));
  if (cell >= 3) paint.fillStyle = warm ? '#cb7020' : '#5c80d4';
  else paint.fillStyle = warm ? '#dd984e' : '#829fe2';
  paint.shadowColor = warm ? 'rgba(255,120,24,0.95)' : 'rgba(80,130,255,0.95)';
  paint.shadowBlur = size * 0.45 * ratio;
  paint.fillText(text, pad, middle);
  paint.shadowBlur = 0;
  paint.fillText(text, pad, middle);

  const { data } = mask.ctx.getImageData(0, 0, wide, tall);
  const found: number[][] = [];
  for (let y = 0; y + cell <= tall; y += cell)
    for (let x = 0; x + cell <= wide; x += cell) {
      let sum = 0;
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) sum += data[((y + j) * wide + x + i) * 4 + 3]!;
      if (sum / (255 * cell * cell) <= 0.34) continue;
      const seed = (y / cell) * 977 + x / cell;
      found.push([
        x / cell,
        y / cell,
        hash(seed),
        Math.floor(hash(seed + 0.37) * NAME_TONES.length),
      ]);
    }
  // 色の切り替えが少なくて済むように、同じ明るさの点をまとめておく。
  found.sort((a, b) => a[3]! - b[3]!);
  const plan: PlaceNamePlan = {
    width,
    wide,
    tall,
    cell,
    core: Math.min(cell - 1, Math.max(1, Math.round(cell * 0.66))),
    warm,
    dots: new Float32Array(found.flat()),
    fill: fill.canvas,
    whole: whole.canvas,
  };
  drawGather(whole.ctx, plan, LED_GATHER, 0, 0, 1);
  return plan;
}

/** 点がどこまで散らばっているか（0＝そろった、1＝まだ見えない）。order は左からの割合。 */
export function scatterOf(order: number, h: number, t: number): number {
  return (1 - clamp01((t - order * 0.28 - h * 0.12) / (LED_GATHER - 0.4))) ** 2;
}

/** 集まりはじめてから t 秒の絵を、画素の目（left・top）に合わせて描く。 */
function drawGather(
  ctx: CanvasRenderingContext2D,
  { cell, core, dots, wide, warm, fill }: PlaceNamePlan,
  t: number,
  left: number,
  top: number,
  alpha: number,
) {
  const colors = warm ? WARM : MOON;
  const settled = clamp01((t - LED_GATHER * 0.5) / (LED_GATHER * 0.5));
  if (settled > 0) {
    ctx.globalAlpha = alpha * settled * settled;
    ctx.drawImage(fill, left, top);
  }
  // 半画素ずらすと、芯だけがクリーム色で、まわりは橙と溶け合った、柔らかい粒になる。
  // 芯が1画素のときは、ずらすと芯が消えるので、そのまま置く（そのぶん、後ろの光を淡くしてある）。
  const inset = core > 1 ? (cell - core) / 2 : 0;
  const columns = wide / cell;
  let color = '';
  for (let i = 0; i < dots.length; i += DOT) {
    const x = dots[i]!;
    const y = dots[i + 1]!;
    const h = dots[i + 2]!;
    const e = scatterOf(x / columns, h, t);
    if (e >= 1) continue;
    const wave = Math.sin(x * 0.05 + y * 0.42 + t * 3) * 0.6 + Math.sin(y * 0.9 + t * 2 + 2) * 0.4;
    const moved = x + (wave * 14 + (h - 0.5) * 34 * e) * e;
    const next = e > 0.35 ? colors.far : e > 0.02 ? colors.near : colors.tones[dots[i + 3]!]!;
    if (next !== color) {
      color = next;
      ctx.fillStyle = next;
    }
    ctx.globalAlpha = alpha * (1 - e) ** 1.3;
    ctx.fillRect(left + moved * cell + inset, top + y * cell + inset, core, core);
  }
}

/** 地名を描く。p はそろい具合（0＝見えない、1＝そろった）。座標はキャンバスの画素。 */
export function drawName(
  ctx: CanvasRenderingContext2D,
  plan: PlaceNamePlan,
  p: number,
  left: number,
  top: number,
  alpha: number,
) {
  if (p <= 0) return;
  if (p < 1) return drawGather(ctx, plan, p * LED_GATHER, left, top, alpha);
  ctx.globalAlpha = alpha;
  ctx.drawImage(plan.whole, left, top);
}

/** 地名ひとつの、いまのようす。 */
export interface NameState {
  /** そろい具合。出ているあいだは1へ、隠れると0へ進む。途中で向きが変わっても、飛ばずに続く。 */
  p: number;
  /** 灯りがともった・選ばれたときの、ゆっくり集まる動きか。隠れていたものがまた出るときは短い。 */
  full: boolean;
  /** 出ている地名を、いちどほどいてから集め直す（場所を選んだとき）。 */
  again: boolean;
}

export const newName = (): NameState => ({ p: 0, full: true, again: false });

/** 灯りがともったところから、地名を集め直す。いま集まっている途中なら、そのまま続ける。 */
export function gatherAgain(name: NameState) {
  if (name.full && name.p > 0) return;
  name.full = true;
  name.again = name.p > 0;
}

/** step 秒だけ進める。shown は、この場所に地名を出せるか。 */
export function stepName(name: NameState, shown: boolean, step: number) {
  if (shown && !name.again) {
    name.p = Math.min(1, name.p + step / (name.full ? LED_GATHER : NAME_RETURN));
    if (name.p === 1) name.full = false;
    return;
  }
  name.p = Math.max(0, name.p - step / NAME_UNTIE);
  if (name.p === 0) name.again = false;
}
