import { alpha, heart, INK, mix, star } from './common';

type Draw = (ctx: CanvasRenderingContext2D, color: string) => void;

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/* 鼻（20種類）。color は肌を少し濃くした色。原点が鼻の先。 ---------------------- */

export const nosePresets: Draw[] = [
  (ctx, c) => {
    stroke(ctx, c, 3.5);
    ctx.beginPath();
    ctx.moveTo(2, -8);
    ctx.quadraticCurveTo(-6, 0, 2, 3);
    ctx.stroke();
  },
  () => {},
  (ctx, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx, c) => {
    ctx.fillStyle = c;
    for (const x of [-4, 4]) {
      ctx.beginPath();
      ctx.ellipse(x, 0, 2.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  (ctx, c) => {
    stroke(ctx, c, 3.5);
    ctx.beginPath();
    ctx.moveTo(3, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(3, 2);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.5);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 2);
    ctx.lineTo(6, 2);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.5);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(0, 1);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3);
    ctx.beginPath();
    ctx.arc(0, -2, 5.5, 0, Math.PI * 2);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(-6, 2);
    ctx.lineTo(6, 2);
    ctx.closePath();
    ctx.stroke();
  },
  (ctx) => {
    ctx.fillStyle = '#ff9aa8';
    ctx.beginPath();
    ctx.arc(0, -1, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(2, -3, 1.8, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx, c) => {
    stroke(ctx, c, 3);
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.quadraticCurveTo(-4, 4, 0, 1);
    ctx.quadraticCurveTo(4, 4, 8, 0);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.2);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(0, 0);
    ctx.quadraticCurveTo(0, 3, 5, 2);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.2);
    ctx.beginPath();
    ctx.arc(0, -2, 6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.2);
    ctx.beginPath();
    ctx.moveTo(-4, -4);
    ctx.lineTo(0, 1);
    ctx.lineTo(4, -4);
    ctx.stroke();
  },
  (ctx, c) => {
    ctx.fillStyle = alpha(c, 0.55);
    ctx.beginPath();
    ctx.ellipse(0, -2, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx, c) => {
    stroke(ctx, c, 3);
    ctx.beginPath();
    ctx.arc(0, -3, 8, 0, Math.PI * 2);
    ctx.stroke();
  },
  (ctx, c) => {
    ctx.fillStyle = alpha(c, 0.6);
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(-5, 2);
    ctx.lineTo(5, 2);
    ctx.closePath();
    ctx.fill();
  },
  (ctx, c) => {
    stroke(ctx, c, 2.6);
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.quadraticCurveTo(-2.5, 3, 0, 0);
    ctx.quadraticCurveTo(2.5, 3, 5, 0);
    ctx.stroke();
  },
  (ctx) => {
    ctx.fillStyle = '#f08aa0';
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(5, -4);
    ctx.lineTo(0, 2);
    ctx.closePath();
    ctx.fill();
  },
  (ctx, c) => {
    stroke(ctx, c, 3.2);
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(2, 0);
    ctx.quadraticCurveTo(1, 4, -4, 2);
    ctx.stroke();
  },
];

/* ほっぺ（10種類）。原点が右のほっぺの真ん中（左は鏡に映す）。 ------------------- */

export const cheekPresets: Draw[] = [
  () => {},
  (ctx) => {
    ctx.fillStyle = 'rgba(255, 120, 140, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx) => {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, 'rgba(255, 110, 130, 0.5)');
    glow.addColorStop(1, 'rgba(255, 110, 130, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx) => {
    ctx.fillStyle = 'rgba(255, 110, 130, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx) => {
    stroke(ctx, 'rgba(240, 90, 110, 0.75)', 2.5);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 7 - 3, 5);
      ctx.lineTo(i * 7 + 3, -5);
      ctx.stroke();
    }
  },
  (ctx) => {
    ctx.fillStyle = 'rgba(230, 70, 80, 0.8)';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx) => {
    ctx.fillStyle = 'rgba(255, 100, 140, 0.6)';
    heart(ctx, 9);
    ctx.fill();
  },
  (ctx) => {
    ctx.fillStyle = 'rgba(255, 150, 90, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx) => {
    ctx.fillStyle = 'rgba(255, 120, 140, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    stroke(ctx, 'rgba(240, 90, 110, 0.7)', 2);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6 - 2, 3);
      ctx.lineTo(i * 6 + 2, -3);
      ctx.stroke();
    }
  },
  (ctx) => {
    stroke(ctx, 'rgba(240, 90, 110, 0.7)', 2.2);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI * 4;
      const r = 1 + (i / 40) * 9;
      const x = Math.cos(t) * r;
      const y = Math.sin(t) * r * 0.8;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },
];

/* ほくろ・そばかすなど（12種類）。顔全体の座標（256四方）で描く。 --------------- */

interface Anchors {
  eyeY: number;
  eyeGap: number;
  mouthY: number;
}

type Mark = (ctx: CanvasRenderingContext2D, a: Anchors) => void;

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r = 2.6): void {
  ctx.fillStyle = 'rgba(70, 45, 40, 0.85)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function freckles(ctx: CanvasRenderingContext2D, a: Anchors, count: number): void {
  ctx.fillStyle = 'rgba(160, 95, 60, 0.55)';
  const spots = [
    [0, 0],
    [9, 4],
    [-8, 6],
    [4, 11],
    [15, -2],
    [-14, 1],
    [11, 13],
    [-4, 15],
  ];
  for (const side of [-1, 1]) {
    for (const [x, y] of spots.slice(0, count)) {
      ctx.beginPath();
      ctx.arc(128 + side * (a.eyeGap + 12) + x! * side, a.eyeY + 32 + y!, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export const markPresets: Mark[] = [
  () => {},
  (ctx, a) => dot(ctx, 128 + a.eyeGap + 14, a.eyeY + 26),
  (ctx, a) => dot(ctx, 128 - a.eyeGap - 14, a.eyeY + 26),
  (ctx, a) => dot(ctx, 128 + 26, a.mouthY - 2),
  (ctx, a) => dot(ctx, 128 - 8, a.mouthY + 26),
  (ctx, a) => freckles(ctx, a, 4),
  (ctx, a) => freckles(ctx, a, 8),
  (ctx, a) => {
    ctx.save();
    ctx.translate(128 + a.eyeGap + 20, a.eyeY + 40);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#f5d3a8';
    ctx.beginPath();
    ctx.roundRect(-16, -6, 32, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(-5, -6, 10, 12);
    ctx.fillStyle = 'rgba(160,110,70,0.5)';
    for (const [x, y] of [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ]) {
      ctx.beginPath();
      ctx.arc(x!, y!, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },
  (ctx, a) => {
    ctx.save();
    ctx.translate(128 + a.eyeGap + 22, a.eyeY + 38);
    star(ctx, 9);
    ctx.fillStyle = '#ffd23f';
    ctx.fill();
    ctx.restore();
  },
  (ctx, a) => {
    ctx.save();
    ctx.translate(128 - a.eyeGap - 22, a.eyeY + 38);
    heart(ctx, 9);
    ctx.fillStyle = '#ff6b9a';
    ctx.fill();
    ctx.restore();
  },
  (ctx, a) => {
    stroke(ctx, 'rgba(60, 40, 40, 0.7)', 2.2);
    for (const side of [-1, 1]) {
      for (const dy of [-6, 2]) {
        ctx.beginPath();
        ctx.moveTo(128 + side * 34, a.mouthY - 14 + dy);
        ctx.lineTo(128 + side * 62, a.mouthY - 18 + dy * 1.8);
        ctx.stroke();
      }
    }
  },
  (ctx, a) => {
    ctx.save();
    ctx.translate(128 + a.eyeGap + 30, a.eyeY - 40);
    ctx.fillStyle = 'rgba(140, 200, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(8, 2, 0, 7);
    ctx.quadraticCurveTo(-8, 2, 0, -10);
    ctx.fill();
    ctx.restore();
  },
];

/* ひげ（12種類）。顔全体の座標で、口の位置を基準に描く。 ------------------------ */

type Beard = (ctx: CanvasRenderingContext2D, color: string, mouthY: number) => void;

function mustache(
  ctx: CanvasRenderingContext2D,
  color: string,
  y: number,
  w: number,
  h: number,
  curl = 0,
): void {
  ctx.fillStyle = color;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(128, y - h * 0.4);
    ctx.quadraticCurveTo(128 + side * w * 0.5, y - h * 1.1, 128 + side * w, y + curl * -h);
    ctx.quadraticCurveTo(128 + side * w * 0.55, y + h * 0.4, 128, y + h * 0.2);
    ctx.fill();
  }
}

export const beardPresets: Beard[] = [
  () => {},
  (ctx, color, y) => {
    ctx.fillStyle = alpha(color, 0.35);
    for (let i = 0; i < 70; i++) {
      const angle = Math.PI * (0.15 + (i / 70) * 0.7);
      const r = 44 + ((i * 37) % 17);
      ctx.beginPath();
      ctx.arc(128 + Math.cos(angle) * r, y - 20 + Math.sin(angle) * r * 0.85, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  (ctx, color, y) => mustache(ctx, color, y - 9, 16, 4),
  (ctx, color, y) => mustache(ctx, color, y - 9, 22, 7),
  (ctx, color, y) => mustache(ctx, color, y - 9, 26, 6, 1.6),
  (ctx, color, y) => {
    mustache(ctx, color, y - 9, 18, 5);
    ctx.beginPath();
    ctx.moveTo(116, y + 10);
    ctx.quadraticCurveTo(128, y + 44, 140, y + 10);
    ctx.fill();
  },
  (ctx, color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(100, y + 14);
    ctx.quadraticCurveTo(128, y + 56, 156, y + 14);
    ctx.quadraticCurveTo(128, y + 30, 100, y + 14);
    ctx.fill();
  },
  (ctx, color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(62, y - 40);
    ctx.quadraticCurveTo(62, y + 60, 128, y + 64);
    ctx.quadraticCurveTo(194, y + 60, 194, y - 40);
    ctx.quadraticCurveTo(176, y + 4, 128, y + 14);
    ctx.quadraticCurveTo(80, y + 4, 62, y - 40);
    ctx.fill();
  },
  (ctx, color, y) => {
    beardPresets[7]!(ctx, color, y);
    mustache(ctx, color, y - 9, 24, 7);
  },
  (ctx, color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(128, y + 17, 5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  (ctx, color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(100, y - 14);
    ctx.quadraticCurveTo(128, y - 26, 156, y - 14);
    ctx.lineTo(160, y + 6);
    ctx.quadraticCurveTo(128, y - 2, 96, y + 6);
    ctx.closePath();
    ctx.fill();
  },
  (ctx, color, y) => {
    stroke(ctx, color, 9);
    ctx.beginPath();
    ctx.moveTo(60, y - 50);
    ctx.quadraticCurveTo(66, y + 44, 128, y + 50);
    ctx.quadraticCurveTo(190, y + 44, 196, y - 50);
    ctx.stroke();
  },
];

/* メガネ（16種類）。顔全体の座標で、目の位置を基準に描く。 ---------------------- */

export interface GlassesAnchor {
  eyeY: number;
  eyeGap: number;
}

type Glasses = (ctx: CanvasRenderingContext2D, color: string, a: GlassesAnchor) => void;

function lenses(
  ctx: CanvasRenderingContext2D,
  color: string,
  a: GlassesAnchor,
  path: (ctx: CanvasRenderingContext2D) => void,
  options: {
    tint?: string | ((ctx: CanvasRenderingContext2D) => CanvasGradient);
    width?: number;
    bridge?: boolean;
    only?: 1 | -1;
  } = {},
): void {
  const width = options.width ?? 4;
  for (const side of options.only ? [options.only] : ([-1, 1] as const)) {
    ctx.save();
    ctx.translate(128 + side * a.eyeGap, a.eyeY);
    ctx.scale(side, 1);
    path(ctx);
    ctx.fillStyle =
      typeof options.tint === 'function'
        ? options.tint(ctx)
        : (options.tint ?? 'rgba(255, 255, 255, 0.16)');
    ctx.fill();
    stroke(ctx, color, width);
    ctx.stroke();
    // レンズのきらり。
    if (options.tint) {
      ctx.save();
      ctx.clip();
      stroke(ctx, 'rgba(255,255,255,0.55)', 3);
      ctx.beginPath();
      ctx.moveTo(-14, -2);
      ctx.lineTo(-2, -14);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  if (options.bridge !== false && !options.only) {
    stroke(ctx, color, width * 0.8);
    ctx.beginPath();
    ctx.moveTo(128 - a.eyeGap + 20, a.eyeY - 4);
    ctx.quadraticCurveTo(128, a.eyeY - 10, 128 + a.eyeGap - 20, a.eyeY - 4);
    ctx.stroke();
  }
}

const shapes = {
  round: (r: number) => (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  },
  oval: (w: number, h: number) => (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
  },
  rect: (w: number, h: number, r: number) => (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.roundRect(-w, -h, w * 2, h * 2, r);
  },
  cat: (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(-20, -8);
    ctx.quadraticCurveTo(4, -18, 26, -20);
    ctx.quadraticCurveTo(24, 16, 0, 17);
    ctx.quadraticCurveTo(-22, 15, -20, -8);
  },
  aviator: (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.lineTo(22, -14);
    ctx.quadraticCurveTo(26, 12, 4, 20);
    ctx.quadraticCurveTo(-20, 16, -18, -14);
  },
};

export const glassesPresets: Glasses[] = [
  () => {},
  (ctx, c, a) => lenses(ctx, c, a, shapes.round(21)),
  (ctx, c, a) => lenses(ctx, c, a, shapes.oval(24, 17)),
  (ctx, c, a) => lenses(ctx, c, a, shapes.rect(23, 18, 5)),
  (ctx, c, a) => lenses(ctx, c, a, shapes.rect(25, 12, 4), { width: 3 }),
  (ctx, c, a) => lenses(ctx, c, a, shapes.cat),
  (ctx, c, a) => {
    lenses(ctx, 'rgba(0,0,0,0.25)', a, shapes.rect(23, 16, 8), { width: 1.5 });
    stroke(ctx, c, 7);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(128 + side * a.eyeGap - 24, a.eyeY - 14);
      ctx.lineTo(128 + side * a.eyeGap + 24, a.eyeY - 14);
      ctx.stroke();
    }
  },
  (ctx, c, a) => lenses(ctx, c, a, shapes.round(28), { width: 4.5 }),
  (ctx, c, a) => lenses(ctx, c, a, shapes.round(14), { width: 3 }),
  (ctx, c, a) => lenses(ctx, c, a, shapes.aviator, { tint: 'rgba(90, 70, 50, 0.55)', width: 3 }),
  (ctx, c, a) => lenses(ctx, c, a, shapes.round(22), { tint: 'rgba(20, 20, 30, 0.88)' }),
  (ctx, c, a) =>
    lenses(
      ctx,
      c,
      a,
      (context) => {
        context.save();
        context.translate(0, 3);
        heart(context, 24);
        context.restore();
      },
      { tint: 'rgba(255, 90, 140, 0.55)' },
    ),
  (ctx, c, a) =>
    lenses(ctx, c, a, (context) => star(context, 27, 0.5), {
      tint: 'rgba(255, 210, 60, 0.55)',
    }),
  (ctx, c, a) => {
    lenses(ctx, c, a, shapes.round(19), { only: 1 });
    stroke(ctx, c, 2);
    ctx.beginPath();
    ctx.moveTo(128 + a.eyeGap + 12, a.eyeY + 15);
    ctx.quadraticCurveTo(128 + a.eyeGap + 18, a.eyeY + 50, 128 + a.eyeGap + 30, a.eyeY + 70);
    ctx.stroke();
  },
  (ctx, c, a) => {
    stroke(ctx, mix(c, INK, 0.3), 10);
    ctx.beginPath();
    ctx.moveTo(0, a.eyeY - 6);
    ctx.lineTo(256, a.eyeY - 6);
    ctx.stroke();
    lenses(ctx, c, a, shapes.round(22), { tint: 'rgba(150, 220, 255, 0.5)', width: 7 });
  },
  (ctx, _c, a) => {
    ctx.save();
    ctx.translate(128 - a.eyeGap, a.eyeY);
    shapes.rect(22, 15, 3)(ctx);
    ctx.fillStyle = 'rgba(255, 60, 60, 0.55)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(128 + a.eyeGap, a.eyeY);
    shapes.rect(22, 15, 3)(ctx);
    ctx.fillStyle = 'rgba(60, 160, 255, 0.55)';
    ctx.fill();
    ctx.restore();
    stroke(ctx, '#ffffff', 5);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(128 + side * a.eyeGap, a.eyeY);
      shapes.rect(22, 15, 3)(ctx);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(128 - a.eyeGap + 22, a.eyeY - 6);
    ctx.lineTo(128 + a.eyeGap - 22, a.eyeY - 6);
    ctx.stroke();
  },
];

/* きせかえのメガネ（rnakaa/family-tree#8）。顔のメガネのかわりに描く。 ----------- */

type Eyewear = (
  ctx: CanvasRenderingContext2D,
  item: { color: string; accent?: string },
  a: GlassesAnchor,
) => void;

export const eyewearPresets: Record<string, Eyewear> = {
  'round-dark': (ctx, item, a) =>
    lenses(ctx, item.color, a, shapes.round(23), { tint: 'rgba(22, 20, 28, 0.9)', width: 4.5 }),
  'aviator-dark': (ctx, item, a) =>
    lenses(ctx, item.color, a, shapes.aviator, { tint: 'rgba(35, 38, 48, 0.88)', width: 3 }),
  goggles: (ctx, item, a) => {
    stroke(ctx, item.accent ?? '#ff9f43', 9);
    ctx.beginPath();
    ctx.moveTo(128 - a.eyeGap - 44, a.eyeY - 2);
    ctx.lineTo(128 + a.eyeGap + 44, a.eyeY - 2);
    ctx.stroke();
    lenses(ctx, item.color, a, shapes.oval(27, 21), {
      tint: 'rgba(130, 200, 255, 0.55)',
      width: 6,
    });
  },
  heart: (ctx, item, a) =>
    lenses(
      ctx,
      item.color,
      a,
      (context) => {
        context.save();
        context.translate(0, 3);
        heart(context, 27);
        context.restore();
      },
      { tint: 'rgba(255, 70, 130, 0.82)', width: 4 },
    ),
  star: (ctx, item, a) =>
    lenses(ctx, item.color, a, (context) => star(context, 30, 0.5), {
      tint: 'rgba(255, 196, 40, 0.82)',
      width: 3.5,
    }),
  rainbow: (ctx, item, a) =>
    lenses(ctx, item.color, a, shapes.rect(26, 17, 8), {
      tint: (context) => {
        const gradient = context.createLinearGradient(-26, 0, 26, 0);
        const colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa'];
        for (let index = 0; index < colors.length; index++) {
          gradient.addColorStop(index / (colors.length - 1), colors[index]!);
        }
        return gradient;
      },
      width: 3,
    }),
};
