import { hash } from './lattice';

/** 灯りの文字を描く下絵。粒の集まり方は時刻だけで決まるので、何度でも描き直せる。 */
export interface LedPlan {
  /** キャンバスの画素数と、文字の枠からはみ出す幅（CSS の画素）。 */
  width: number;
  height: number;
  ratio: number;
  left: number;
  top: number;
  cell: number;
  /** 粒ひとつにつき、x・y（目）・明るさ・乱数。 */
  dots: Float32Array;
  /** 文字のまわりの、弱いにじみ。 */
  fill: HTMLCanvasElement;
}

/** dots の、粒ひとつぶんの数。 */
const DOT = 4;

/**
 * 粒ごとに少しだけ違う明るさ（時間では変わらない）。作り物の電球らしく見せるためで、
 * 0.75 を下回ると、暗くて抜けて見える粒ができる。1 を超えたぶんは、白に寄る。
 */
const SPREAD = [0.8, 1.1] as const;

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
  const cell = Math.max(2, Math.round((size * ratio) / 17));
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
  ctx.setTransform(ratio, 0, 0, ratio, left * ratio, pad * ratio);
  // 太い字は、粒にすると画と画のあいだがつぶれる。粒そのものが太さになるので、細めの字を写す。
  ctx.font = `500 ${size}px ${style.fontFamily}`;
  ctx.textBaseline = 'alphabetic';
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
  // 文字のまわりに、弱いにじみだけを置く。粒と粒のあいだは、暗いすき間のまま残す。
  // にじみは重いので、1文字ずつではなく、書き終えた文字の並びをまとめて1回でぼかす
  // （元の絵は画面の外に置き、ずらした影だけを写す）。
  paint.save();
  paint.shadowOffsetX = width * 2;
  paint.shadowBlur = size * 0.5 * ratio;
  paint.shadowColor = 'rgba(255,96,10,0.3)';
  paint.drawImage(mask, -width * 2, 0);
  paint.restore();

  settle(paint);
  const { data } = ctx.getImageData(0, 0, width, height);
  const found: number[] = [];
  for (let y = 0; y + cell <= height; y += cell)
    for (let x = 0; x + cell <= width; x += cell) {
      let sum = 0;
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) sum += data[((y + j) * width + x + i) * 4 + 3]!;
      const v = sum / (255 * cell * cell);
      if (v <= 0.4) continue;
      const seed = (y / cell) * 977 + x / cell;
      const spread = SPREAD[0] + (SPREAD[1] - SPREAD[0]) * hash(seed + 0.37);
      found.push(x / cell, y / cell, Math.min(1, 0.84 + v * 0.2) * spread, hash(seed));
    }
  const dots = new Float32Array(found);
  // 画面の画素の境目に合わせる。半端な位置に置くと、ぼやけて、となりの粒とつながって見える。
  const align = (at: number) => Math.round(at * ratio) / ratio - at;
  return {
    width,
    height,
    ratio,
    left: left - align(box.left),
    top: pad - align(box.top),
    cell,
    dots,
    fill,
  };
}

/** 粒の絵（遠い・近い・そろった・とくに明るい）。大きさごとに1度だけ作る。 */
const lamps = new Map<number, HTMLCanvasElement[]>();
function lampsOf(size: number): HTMLCanvasElement[] {
  const made =
    lamps.get(size) ??
    ['#a88c84', '#fff0c8', size < 2 ? '#fff0c4' : '#ffe2a0', '#fff6dc'].map((color) => {
      const lamp = document.createElement('canvas');
      lamp.width = size;
      lamp.height = size;
      const ctx = lamp.getContext('2d');
      if (ctx) {
        ctx.fillStyle = color;
        // 2画素までは、丸めるとかえってぼやける。
        if (size < 3) ctx.fillRect(0, 0, size, size);
        else {
          ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return lamp;
    });
  lamps.set(size, made);
  return made;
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
  const gap = Math.max(1, Math.round(cell * 0.36));
  const inset = gap >> 1;
  const [far, near, still, hot] = lampsOf(cell - gap);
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
    const level = dots[i + 2]!;
    ctx.globalAlpha = Math.min(1, level * (1 - e) ** 1.3);
    const lamp = e > 0.35 ? far : e > 0.02 ? near : level > 1 ? hot : still;
    ctx.drawImage(lamp!, moved * cell + inset, y * cell + inset);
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
