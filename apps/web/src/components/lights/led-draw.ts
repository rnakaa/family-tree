import { BREATH, glowOf, riseAt, swayOf } from './breath';
import { hash, markThin } from './lattice';

/** 灯りの文字を描く下絵。粒の集まり方は時刻だけで決まるので、何度でも描き直せる。 */
export interface LedPlan {
  /** キャンバスの画素数と、文字の枠からはみ出す幅（CSS の画素）。 */
  width: number;
  height: number;
  ratio: number;
  left: number;
  top: number;
  cell: number;
  /** 粒ひとつにつき、x・y（目）・濃さ・乱数3つ・細い線の点か（1か0）。 */
  dots: Float32Array;
  /** 文字のかたちそのもの（粒のあいだを満たす光）と、そのまわりのにじみ。 */
  fill: HTMLCanvasElement;
}

/** dots の、粒ひとつぶんの数。 */
const DOT = 7;

export const LED_GATHER = 1.15;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/**
 * ブラウザは描く命令をためておき、はじめて使うときにまとめて描く。にじみは重いので、
 * 1画素だけ読んで、いま描ききらせておく（文字が出る瞬間に詰まらないように）。
 */
function settle(ctx: CanvasRenderingContext2D) {
  ctx.getImageData(0, 0, 1, 1);
}

/** 画面に並んだ文字（折り返しもそのまま）を写し取り、粒の並びにする。 */
export function planLed(host: HTMLElement): LedPlan | null {
  const text = [...host.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) as
    | Text
    | undefined;
  const box = host.getBoundingClientRect();
  if (!text || box.width === 0) return null;
  const style = getComputedStyle(host);
  const size = Number.parseFloat(style.fontSize);
  // 出てくる動きの途中で測っても、文字の大きさがずれないようにする。
  const scale = box.width / host.offsetWidth || 1;
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const cell = Math.max(2, Math.round((size * ratio) / 13));
  // 粒が横から流れてくる余白。画面の外へははみ出さない（横に動く画面にしないため）。
  const reach = size * 1.6;
  const snap = (value: number) => Math.max(0, Math.ceil((value * ratio) / cell)) * (cell / ratio);
  const left = snap(Math.min(reach, Math.max(0, box.left)));
  const right = Math.min(reach, Math.max(0, document.documentElement.clientWidth - box.right));
  const pad = snap(size * 0.5);
  const width = Math.ceil((host.offsetWidth + left + right) * ratio);
  const height = Math.ceil((host.offsetHeight + pad * 2) * ratio);

  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  const fill = document.createElement('canvas');
  fill.width = width;
  fill.height = height;
  // にじみは、GPU に頼むと最初の1回の用意が長い（0.4秒、GPU のない端末では10秒）。計算で描くと一瞬で済む。
  const paint = fill.getContext('2d', { willReadFrequently: true });
  if (!ctx || !paint) return null;
  for (const target of [ctx, paint]) {
    target.setTransform(ratio, 0, 0, ratio, left * ratio, pad * ratio);
    target.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    target.textBaseline = 'alphabetic';
  }
  const metrics = ctx.measureText('家');
  const glyphs: { text: string; x: number; y: number }[] = [];
  const range = document.createRange();
  let at = 0;
  for (const letter of text.data) {
    range.setStart(text, at);
    at += letter.length;
    range.setEnd(text, at);
    const rect = range.getClientRects()[0];
    if (!rect || letter.trim() === '') continue;
    const tall = metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent;
    const y =
      (rect.top - box.top) / scale +
      (rect.height / scale - tall) / 2 +
      metrics.fontBoundingBoxAscent;
    glyphs.push({ text: letter, x: (rect.left - box.left) / scale, y });
  }
  ctx.fillStyle = '#fff';
  for (const glyph of glyphs) ctx.fillText(glyph.text, glyph.x, glyph.y);
  // にじみを2回、その上に濃いだいだい色のかたちを置く。
  // 粒が細かくて見分けにくい大きさでは、かたちの光を明るくして読みやすさを守る。
  // にじみは重いので、1文字ずつではなく、書き終えた文字の並びをまとめて1回でぼかす
  // （元の絵は画面の外に置き、ずらした影だけを写す）。
  paint.save();
  paint.setTransform(1, 0, 0, 1, 0, 0);
  paint.shadowOffsetX = width * 2;
  for (const [blur, color] of [
    [size * 0.5, 'rgba(255,96,10,0.62)'],
    [size * 0.12, 'rgba(255,110,20,0.55)'],
  ] as const) {
    paint.shadowBlur = blur * ratio;
    paint.shadowColor = color;
    paint.drawImage(mask, -width * 2, 0);
  }
  paint.restore();
  paint.fillStyle = cell >= 3 ? '#c66a18' : '#dd8426';
  for (const glyph of glyphs) paint.fillText(glyph.text, glyph.x, glyph.y);

  settle(paint);
  const { data } = ctx.getImageData(0, 0, width, height);
  const found: number[] = [];
  for (let y = 0; y + cell <= height; y += cell)
    for (let x = 0; x + cell <= width; x += cell) {
      let sum = 0;
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) sum += data[((y + j) * width + x + i) * 4 + 3]!;
      const v = sum / (255 * cell * cell);
      if (v <= 0.34) continue;
      const seed = (y / cell) * 977 + x / cell;
      found.push(x / cell, y / cell, Math.min(1, 0.25 + v * 0.8));
      found.push(hash(seed), hash(seed + 0.37), hash(seed + 0.71), 0);
    }
  const dots = new Float32Array(found);
  markThin(dots, DOT, 6);
  return { width, height, ratio, left, top: pad, cell, dots, fill };
}

/** 集まりはじめてから t 秒の絵。LED_GATHER を過ぎると、そろって動かない。 */
export function drawLed(ctx: CanvasRenderingContext2D, plan: LedPlan, t: number) {
  const { cell, dots, width, height } = plan;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  const settled = clamp01((t - LED_GATHER * 0.5) / (LED_GATHER * 0.5));
  ctx.globalAlpha = settled * settled;
  if (settled > 0) ctx.drawImage(plan.fill, 0, 0);
  const core = Math.max(1, Math.round(cell * 0.66));
  const inset = (cell - core) / 2;
  const columns = width / cell;
  for (let i = 0; i < dots.length; i += DOT) {
    const x = dots[i]!;
    const y = dots[i + 1]!;
    const h = dots[i + 3]!;
    const delay = (x / columns) * 0.28 + h * 0.12;
    const e = (1 - clamp01((t - delay) / (LED_GATHER - 0.4))) ** 2;
    if (e >= 1) continue;
    const wave = Math.sin(x * 0.05 + y * 0.42 + t * 3) * 0.6 + Math.sin(y * 0.9 + t * 2 + 2) * 0.4;
    const moved = x + (wave * 14 + (h - 0.5) * 34 * e) * e;
    ctx.globalAlpha = Math.min(1, dots[i + 2]! * (1 - e) ** 1.3);
    ctx.fillStyle = e > 0.35 ? '#a88c84' : e > 0.02 ? '#fff0c8' : '#fff0bf';
    ctx.fillRect(moved * cell + inset, y * cell + inset, core, core);
  }
  ctx.globalAlpha = 1;
}

/**
 * そろって灯ってから since 秒の絵。粒は、点ごとにばらばらに明滅し、左右にわずかに漂う。
 * 文字のかたちの光は動かさない（粒が暗くなっているときも、文字が読めるように）。
 */
export function drawLedBreath(
  ctx: CanvasRenderingContext2D,
  plan: LedPlan,
  since: number,
  /** 漂わせるか。動きを減らす設定では、明るさだけを変える。 */
  drift: boolean,
) {
  const { cell, dots, width, height } = plan;
  const full = riseAt(since);
  const sway = drift ? BREATH.textSway * full : 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.globalAlpha = 1 - full * (1 - BREATH.textBase);
  ctx.drawImage(plan.fill, 0, 0);
  const core = Math.max(1, Math.round(cell * 0.66));
  const inset = (cell - core) / 2;
  ctx.fillStyle = '#fff0bf';
  for (let i = 0; i < dots.length; i += DOT) {
    const y = dots[i + 1]!;
    const [a, b, c] = [dots[i + 3]!, dots[i + 4]!, dots[i + 5]!];
    const thin = dots[i + 6] === 1;
    const glow = glowOf(a, b, c, thin, since);
    const x = dots[i]! + swayOf(a, b, c, thin, since) * sway;
    ctx.globalAlpha = Math.min(1, dots[i + 2]! * (1 + full * (glow - 1)));
    ctx.fillRect(x * cell + inset, y * cell + inset, core, core);
  }
  ctx.globalAlpha = 1;
}

export interface LedSprite {
  image: HTMLCanvasElement;
  /** 文字そのものの幅（CSS の画素）。まわりに、にじみの余白がつく。 */
  width: number;
  ratio: number;
}

/** 1行の短い文字（地名）を、そろって灯った粒の絵にしておく。warm でなければ月の色にする。 */
export function ledSprite(text: string, size: number, ratio: number, warm: boolean): LedSprite {
  const image = document.createElement('canvas');
  const cell = Math.max(3, Math.round((size * ratio) / 7));
  const font = `700 ${size}px "Noto Sans JP", "Noto Sans CJK JP", "Inter", system-ui, sans-serif`;
  // GPU に頼むと、地球儀を描いている最中は順番待ちで画面が止まる。小さな絵なので、計算で描く。
  const measure = image.getContext('2d', { willReadFrequently: true });
  if (!measure) return { image, width: 0, ratio };
  measure.font = font;
  measure.letterSpacing = '0.06em';
  const width = measure.measureText(text).width;
  const pad = size * 0.6;
  image.width = Math.ceil((width + pad * 2) * ratio);
  image.height = Math.ceil((size * 1.3 + pad * 2) * ratio);
  const mask = document.createElement('canvas');
  mask.width = image.width;
  mask.height = image.height;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  const paint = measure;
  if (!ctx) return { image, width, ratio };
  for (const target of [ctx, paint]) {
    target.setTransform(ratio, 0, 0, ratio, 0, 0);
    target.font = font;
    target.letterSpacing = '0.06em';
    target.textBaseline = 'middle';
  }
  const middle = image.height / ratio / 2;
  ctx.fillText(text, pad, middle);
  // 地図の灯りの上でも読めるよう、まず暗いふちを敷く。
  paint.lineJoin = 'round';
  paint.lineWidth = 5;
  paint.strokeStyle = 'rgba(8,4,2,0.72)';
  paint.strokeText(text, pad, middle);
  paint.fillStyle = warm ? '#ffdca6' : '#d2e1ff';
  paint.shadowColor = warm ? 'rgba(255,120,24,0.95)' : 'rgba(80,130,255,0.95)';
  paint.shadowBlur = size * 0.45 * ratio;
  paint.fillText(text, pad, middle);
  paint.shadowBlur = 0;
  paint.fillText(text, pad, middle);
  // 小さい字を粒だけで描くと読めないので、明るい字に細い格子の影を落として、粒の並びに見せる。
  // 影は字の中だけにかける（下の絵の、字のところだけを取り出して重ねる）。
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = warm ? 'rgba(140,52,4,0.46)' : 'rgba(30,60,140,0.44)';
  const lines = new Path2D();
  const thin = Math.max(1, Math.round(ratio * 0.8));
  for (let x = 0; x < mask.width; x += cell) lines.rect(x, 0, thin, mask.height);
  for (let y = 0; y < mask.height; y += cell) lines.rect(0, y, mask.width, thin);
  ctx.fill(lines);
  paint.setTransform(1, 0, 0, 1, 0, 0);
  paint.drawImage(mask, 0, 0);
  settle(paint);
  return { image, width, ratio };
}
