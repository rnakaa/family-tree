/**
 * 顔のパーツを描くための共通の道具。顔の絵は 256×256 の座標で描く（大きな絵のときは拡大して描く）。
 */

export type Expression = 'open' | 'blink' | 'happy' | 'surprised' | 'sleepy' | 'wink';

export const INK = '#2b2233';

/** 色を混ぜる（t=0 で a、t=1 で b）。 */
export function mix(a: string, b: string, t: number): string {
  const pa = parse(a);
  const pb = parse(b);
  const channel = (i: number) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

export function alpha(color: string, value: number): string {
  const [r, g, b] = parse(color);
  return `rgba(${r}, ${g}, ${b}, ${value})`;
}

function parse(color: string): [number, number, number] {
  if (color.startsWith('rgb')) {
    const parts = color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  }
  const value = color.replace('#', '');
  const full = value.length === 3 ? [...value].map((c) => c + c).join('') : value;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

/** 左右の2つを描く。右の顔のパーツを描く関数を、左は鏡に映して使う。 */
export function pair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  gap: number,
  tilt: number,
  draw: (side: 1 | -1) => void,
): void {
  for (const side of [1, -1] as const) {
    ctx.save();
    ctx.translate(cx + gap * side, cy);
    ctx.scale(side, 1);
    ctx.rotate(-tilt);
    draw(side);
    ctx.restore();
  }
}

export function star(ctx: CanvasRenderingContext2D, r: number, inner = 0.45, points = 5): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? r : r * inner;
    const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function heart(ctx: CanvasRenderingContext2D, size: number): void {
  const s = size;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.45, -s * 1.05, 0, -s * 0.42);
  ctx.bezierCurveTo(s * 0.45, -s * 1.05, s * 1.1, -s * 0.35, 0, s * 0.35);
  ctx.closePath();
}
