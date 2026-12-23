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
  /** 粒ひとつにつき、x・y（目）・濃さ。 */
  dots: Float32Array;
  /** 文字のかたちそのもの（粒のあいだを満たす光）と、そのまわりのにじみ。 */
  fill: HTMLCanvasElement;
}

export const LED_GATHER = 1.15;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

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
  const paint = fill.getContext('2d');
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
  paint.fillStyle = cell >= 3 ? '#c66a18' : '#dd8426';
  for (const [blur, color] of [
    [size * 0.5, 'rgba(255,96,10,0.5)'],
    [size * 0.12, 'rgba(255,110,20,0.55)'],
    [0, 'transparent'],
  ] as const) {
    paint.shadowBlur = blur * ratio;
    paint.shadowColor = color;
    for (const glyph of glyphs) paint.fillText(glyph.text, glyph.x, glyph.y);
  }

  const { data } = ctx.getImageData(0, 0, width, height);
  const found: number[] = [];
  for (let y = 0; y + cell <= height; y += cell)
    for (let x = 0; x + cell <= width; x += cell) {
      let sum = 0;
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) sum += data[((y + j) * width + x + i) * 4 + 3]!;
      const v = sum / (255 * cell * cell);
      if (v > 0.34) found.push(x / cell, y / cell, Math.min(1, 0.25 + v * 0.8));
    }
  return { width, height, ratio, left, top: pad, cell, dots: new Float32Array(found), fill };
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
  for (let i = 0; i < dots.length; i += 3) {
    const x = dots[i]!;
    const y = dots[i + 1]!;
    const h = hash(y * 977 + x);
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
