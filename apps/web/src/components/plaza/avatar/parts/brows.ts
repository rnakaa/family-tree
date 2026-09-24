import { alpha } from './common';

type Taper = 'out' | 'in' | 'both' | 'even';
type Special = 'dot' | 'bushy' | 'wave' | 'hook' | 'kink' | 'double' | 'faint';

interface BrowPreset {
  /** 半分の長さ・太さ・反り（上に凸が正）・傾き（正で眉間が下がる＝怒り眉）。 */
  len: number;
  thick: number;
  curve: number;
  tilt: number;
  taper: Taper;
  special?: Special;
}

const b = (
  len: number,
  thick: number,
  curve: number,
  tilt = 0,
  taper: Taper = 'out',
  special?: Special,
): BrowPreset => ({ len, thick, curve, tilt, taper, special });

/** 30種類の眉。 */
export const browPresets: BrowPreset[] = [
  b(20, 5, 6),
  b(20, 3, 6),
  b(22, 8, 6),
  b(20, 5, 0, 0, 'even'),
  b(22, 8, 0, 0, 'even'),
  b(20, 5, 12),
  b(20, 6, 3, 0.35),
  b(21, 8, 2, 0.42),
  b(19, 5, 4, -0.35),
  b(19, 3.5, 5, -0.42),
  b(12, 6, 3, 0, 'even'),
  b(11, 3.5, 3, 0, 'even'),
  b(8, 6, 0, 0, 'even', 'dot'),
  b(11, 8, 0, 0, 'even', 'dot'),
  b(20, 4.5, 3, 0, 'even', 'wave'),
  b(20, 5, 2, 0, 'even', 'hook'),
  b(22, 9, 5, 0, 'even', 'bushy'),
  b(24, 4, 1, 0, 'even'),
  b(22, 6, 7, 0, 'both'),
  b(20, 6, 5, 0, 'in'),
  b(20, 5, -4, 0, 'even'),
  b(20, 7, 3, -0.2, 'out'),
  b(20, 5, 8, -0.2, 'both'),
  b(20, 5, 9, 0, 'even', 'kink'),
  b(25, 2.5, 10, 0, 'even'),
  b(7, 5, 1, 0, 'even'),
  b(19, 2.5, 5, 0, 'even', 'double'),
  b(27, 6, 3, 0.1, 'in'),
  b(20, 6, 6, 0, 'out', 'faint'),
  b(21, 6, 5, 0, 'even', 'bushy'),
];

function point(t: number, len: number, curve: number): [number, number] {
  // 眉間（-len）から外側（+len）への2次曲線。
  const x = -len + t * len * 2;
  const y = -4 * curve * t * (1 - t);
  return [x, y];
}

function widthAt(t: number, thick: number, taper: Taper): number {
  switch (taper) {
    case 'out':
      return thick * (1 - t * 0.65);
    case 'in':
      return thick * (0.45 + t * 0.55);
    case 'both':
      return thick * (0.35 + Math.sin(t * Math.PI) * 0.65);
    case 'even':
      return thick;
  }
}

function tapered(ctx: CanvasRenderingContext2D, preset: BrowPreset, wave = 0, kink = false): void {
  const steps = 16;
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let [x, y] = point(t, preset.len, preset.curve);
    if (wave) y += Math.sin(t * Math.PI * 3) * wave;
    if (kink) y = t < 0.62 ? -t * preset.curve * 1.35 : -(1 - t) * preset.curve * 2.2;
    const [nx, ny] = point(Math.min(1, t + 0.01), preset.len, preset.curve);
    const dx = nx - x || 1;
    const dy = ny - y;
    const length = Math.hypot(dx, dy);
    const half = widthAt(t, preset.thick, preset.taper) / 2;
    upper.push([x + (dy / length) * half, y - (dx / length) * half]);
    lower.push([x - (dy / length) * half, y + (dx / length) * half]);
  }
  ctx.beginPath();
  const [first, ...rest] = upper;
  ctx.moveTo(first![0], first![1]);
  for (const [x, y] of rest) ctx.lineTo(x, y);
  for (const [x, y] of lower.reverse()) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  // 端は丸く。
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** 片方の眉を、原点を中心に描く（+x が顔の外側）。 */
export function drawBrow(ctx: CanvasRenderingContext2D, index: number, color: string): void {
  const preset = browPresets[index] ?? browPresets[0]!;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.rotate(-preset.tilt);
  switch (preset.special) {
    case 'dot':
      ctx.beginPath();
      ctx.ellipse(-preset.len * 0.4, 0, preset.len, preset.thick, -0.15, 0, Math.PI * 2);
      ctx.fill();
      return;
    case 'bushy':
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const [x, y] = point(t, preset.len, preset.curve);
        ctx.beginPath();
        ctx.ellipse(x, y, preset.thick * 0.75, preset.thick * 0.55, -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    case 'wave':
      tapered(ctx, preset, 2.2);
      return;
    case 'kink':
      tapered(ctx, preset, 0, true);
      return;
    case 'hook': {
      tapered(ctx, { ...preset, len: preset.len * 0.8 });
      ctx.lineWidth = preset.thick;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(preset.len * 0.8, 0);
      ctx.lineTo(preset.len * 1.05, preset.thick * 1.4);
      ctx.stroke();
      return;
    }
    case 'double':
      tapered(ctx, preset);
      ctx.translate(0, -6);
      tapered(ctx, { ...preset, len: preset.len * 0.85 });
      return;
    case 'faint':
      ctx.fillStyle = alpha(color, 0.38);
      ctx.strokeStyle = alpha(color, 0.38);
      tapered(ctx, preset);
      return;
    default:
      tapered(ctx, preset);
  }
}
