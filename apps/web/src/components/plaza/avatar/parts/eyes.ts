import { alpha, type Expression, heart, INK, mix, star } from './common';

type Shape =
  | 'oval'
  | 'round'
  | 'almond'
  | 'droop'
  | 'upturn'
  | 'wide'
  | 'square'
  | 'tear'
  | 'cat'
  | 'narrow';

type Kind =
  | 'solid'
  | 'mii'
  | 'dot'
  | 'line'
  | 'arc'
  | 'star'
  | 'heart'
  | 'chevron'
  | 'sparkle'
  | 'button';

interface EyePreset {
  kind: Kind;
  shape: Shape;
  /** 半分の幅と高さ。 */
  w: number;
  h: number;
  lashes?: number;
}

const e = (kind: Kind, shape: Shape, w: number, h: number, lashes = 0): EyePreset => ({
  kind,
  shape,
  w,
  h,
  lashes,
});

/** 40種類の目。塗りつぶしのアニメ目、白目のある目、点や線の目、星やハートの目。 */
export const eyePresets: EyePreset[] = [
  e('solid', 'oval', 18, 25),
  e('solid', 'oval', 15, 22),
  e('solid', 'oval', 20, 28),
  e('solid', 'round', 18, 18),
  e('solid', 'round', 14, 14),
  e('solid', 'almond', 22, 17),
  e('solid', 'droop', 21, 17),
  e('solid', 'upturn', 21, 17),
  e('solid', 'wide', 18, 14),
  e('solid', 'square', 15, 19),
  e('solid', 'tear', 17, 22),
  e('solid', 'cat', 22, 15),
  e('solid', 'narrow', 22, 12),
  e('solid', 'oval', 12, 17),
  e('solid', 'oval', 18, 25, 2),
  e('solid', 'droop', 21, 17, 3),
  e('solid', 'almond', 22, 17, 2),
  e('solid', 'round', 18, 18, 1),
  e('solid', 'upturn', 21, 17, 2),
  e('mii', 'almond', 22, 15),
  e('mii', 'round', 17, 17),
  e('mii', 'droop', 21, 15),
  e('mii', 'upturn', 21, 15),
  e('mii', 'cat', 22, 14),
  e('mii', 'oval', 16, 21),
  e('mii', 'narrow', 23, 11),
  e('mii', 'almond', 22, 15, 2),
  e('mii', 'round', 20, 20),
  e('mii', 'wide', 22, 14),
  e('dot', 'oval', 10, 12),
  e('dot', 'oval', 7, 9),
  e('line', 'oval', 16, 0),
  e('arc', 'oval', 16, 12),
  e('star', 'round', 16, 16),
  e('heart', 'round', 16, 16),
  e('chevron', 'oval', 14, 16),
  e('sparkle', 'oval', 19, 26),
  e('sparkle', 'round', 18, 18),
  e('button', 'round', 15, 15),
  e('button', 'oval', 12, 16),
];

function shapePath(ctx: CanvasRenderingContext2D, shape: Shape, w: number, h: number): void {
  ctx.beginPath();
  switch (shape) {
    case 'oval':
      ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
      break;
    case 'round':
      ctx.arc(0, 0, (w + h) / 2, 0, Math.PI * 2);
      break;
    case 'wide':
      ctx.ellipse(0, 0, w * 1.2, h * 0.8, 0, 0, Math.PI * 2);
      break;
    case 'narrow':
      ctx.ellipse(0, 0, w, h * 0.7, 0, 0, Math.PI * 2);
      break;
    case 'square':
      ctx.roundRect(-w, -h, w * 2, h * 2, Math.min(w, h) * 0.6);
      break;
    case 'almond':
      ctx.moveTo(-w, h * 0.1);
      ctx.quadraticCurveTo(0, -h * 1.45, w, -h * 0.15);
      ctx.quadraticCurveTo(w * 0.2, h * 1.3, -w, h * 0.1);
      break;
    case 'droop':
      ctx.moveTo(-w, -h * 0.35);
      ctx.bezierCurveTo(-w * 0.3, -h * 1.3, w * 0.8, -h * 0.75, w, h * 0.45);
      ctx.bezierCurveTo(w * 0.5, h * 1.2, -w * 0.8, h * 0.95, -w, -h * 0.35);
      break;
    case 'upturn':
      ctx.moveTo(-w, h * 0.35);
      ctx.bezierCurveTo(-w * 0.4, -h * 1.1, w * 0.6, -h * 1.2, w, -h * 0.45);
      ctx.bezierCurveTo(w * 0.7, h * 0.8, -w * 0.6, h * 1.2, -w, h * 0.35);
      break;
    case 'cat':
      ctx.moveTo(-w, h * 0.2);
      ctx.quadraticCurveTo(-w * 0.1, -h * 1.3, w * 1.05, -h * 0.6);
      ctx.quadraticCurveTo(w * 0.35, h * 1.25, -w, h * 0.2);
      break;
    case 'tear':
      ctx.moveTo(-w * 0.85, -h * 0.95);
      ctx.bezierCurveTo(w * 0.9, -h * 1.05, w * 1.15, h * 0.9, 0, h);
      ctx.bezierCurveTo(-w * 1.1, h * 0.95, -w * 1.05, -h * 0.2, -w * 0.85, -h * 0.95);
      break;
  }
  ctx.closePath();
}

function lashes(ctx: CanvasRenderingContext2D, w: number, h: number, count: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const t = -0.18 * Math.PI - i * 0.17 * Math.PI;
    const x = Math.cos(t) * w;
    const y = Math.sin(t) * h;
    const nx = Math.cos(t) * 1.3;
    const ny = Math.sin(t) * 0.8 - 0.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + nx * 9, y + ny * 9);
    ctx.stroke();
  }
}

function closedEye(ctx: CanvasRenderingContext2D, w: number, h: number, count: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w, h * 0.05);
  ctx.quadraticCurveTo(0, h * 0.6 + 4, w, h * 0.05);
  ctx.stroke();
  if (count > 0) {
    ctx.lineWidth = 3;
    for (let i = 0; i < Math.min(count, 2); i++) {
      const x = w * (0.55 + i * 0.3);
      ctx.beginPath();
      ctx.moveTo(x, h * 0.18);
      ctx.lineTo(x + 6, h * 0.18 + 6);
      ctx.stroke();
    }
  }
}

function happyEye(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.95, h * 0.3 + 2);
  ctx.quadraticCurveTo(0, -h * 0.85 - 4, w * 0.95, h * 0.3 + 2);
  ctx.stroke();
}

function solid(ctx: CanvasRenderingContext2D, preset: EyePreset, color: string, bright = 1): void {
  const { shape, w, h } = preset;
  ctx.save();
  shapePath(ctx, shape, w, h);
  ctx.fillStyle = mix(color, INK, preset.kind === 'button' ? 0.85 : 0.55);
  ctx.fill();
  ctx.clip();
  if (preset.kind !== 'button') {
    const glow = ctx.createRadialGradient(0, h * 0.6, 1, 0, h * 0.6, h * 1.15);
    glow.addColorStop(0, mix(color, '#ffffff', 0.25));
    glow.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-w * 1.5, -h * 1.5, w * 3, h * 3);
  }
  ctx.fillStyle = '#ffffff';
  const r = Math.min(w, h);
  if (preset.kind === 'sparkle') {
    ctx.save();
    ctx.translate(w * 0.25, -h * 0.35);
    star(ctx, r * 0.5 * bright, 0.32, 4);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.arc(w * 0.28, -h * 0.36, r * 0.4 * bright, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(-w * 0.3, h * 0.4, r * 0.17 * bright, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  shapePath(ctx, shape, w, h);
  ctx.stroke();
}

function mii(ctx: CanvasRenderingContext2D, preset: EyePreset, color: string, bright = 1): void {
  const { shape, w, h } = preset;
  ctx.save();
  shapePath(ctx, shape, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.clip();
  const r = Math.min(w, h * (shape === 'narrow' ? 1.3 : 1)) * 0.85 * bright;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(w * 0.05, h * 0.08, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(w * 0.05, h * 0.08, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(w * 0.05 + r * 0.35, h * 0.08 - r * 0.35, r * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  shapePath(ctx, shape, w, h);
  ctx.stroke();
  // 上まぶたは太く。
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w * 2, -h * 2, w * 4, h * 1.85);
  ctx.clip();
  ctx.lineWidth = 5.5;
  shapePath(ctx, shape, w, h);
  ctx.stroke();
  ctx.restore();
}

function drawOpen(
  ctx: CanvasRenderingContext2D,
  preset: EyePreset,
  color: string,
  bright = 1,
): void {
  const { kind, w, h } = preset;
  switch (kind) {
    case 'solid':
    case 'sparkle':
    case 'button':
      solid(ctx, preset, color, bright);
      break;
    case 'mii':
      mii(ctx, preset, color, bright);
      break;
    case 'dot':
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * bright, h * bright, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(w * 0.35, -h * 0.35, Math.max(1.5, w * 0.3), 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'line':
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(0, 3, w, 0);
      ctx.stroke();
      break;
    case 'arc':
      happyEye(ctx, w, h);
      break;
    case 'star':
      star(ctx, Math.max(w, h) * 1.05 * bright);
      ctx.fillStyle = mix(color, '#ffd23f', 0.55);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      break;
    case 'heart':
      ctx.save();
      ctx.translate(0, 3);
      heart(ctx, Math.max(w, h) * 1.05 * bright);
      ctx.fillStyle = mix(color, '#ff5c8a', 0.65);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-w * 0.35, -h * 0.35, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    case 'chevron':
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.6, -h * 0.8);
      ctx.lineTo(-w * 0.6, 0);
      ctx.lineTo(w * 0.6, h * 0.8);
      ctx.stroke();
      break;
  }
  if (preset.lashes) lashes(ctx, preset.w, preset.h, preset.lashes);
}

/**
 * 片方の目を、原点を中心に描く（+x が顔の外側）。
 * side は、ウインクのときにどちらを閉じるかに使う。
 */
export function drawEye(
  ctx: CanvasRenderingContext2D,
  index: number,
  color: string,
  expression: Expression,
  side: 1 | -1,
): void {
  const preset = eyePresets[index] ?? eyePresets[0]!;
  const { kind, w, h } = preset;
  const simple = kind === 'line' || kind === 'arc' || kind === 'chevron';
  switch (expression) {
    case 'blink':
      if (simple) drawOpen(ctx, preset, color);
      else closedEye(ctx, w, Math.max(h, 10), preset.lashes ?? 0);
      return;
    case 'happy':
      happyEye(ctx, w, Math.max(h, 12));
      return;
    case 'wink':
      if (side === -1) happyEye(ctx, w, Math.max(h, 12));
      else drawOpen(ctx, preset, color);
      return;
    case 'surprised':
      if (simple) {
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.save();
      ctx.scale(1.12, 1.12);
      drawOpen(ctx, preset, color, 0.8);
      ctx.restore();
      return;
    case 'sleepy': {
      if (simple) {
        drawOpen(ctx, preset, color);
        return;
      }
      const lid = -Math.max(h, 10) * 0.05;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w * 2, lid, w * 4, h * 3 + 10);
      ctx.clip();
      drawOpen(ctx, { ...preset, lashes: 0 }, color);
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 1.05, lid + 1);
      ctx.quadraticCurveTo(0, lid - 3, w * 1.05, lid + 1);
      ctx.stroke();
      return;
    }
    default:
      drawOpen(ctx, preset, color);
  }
}
