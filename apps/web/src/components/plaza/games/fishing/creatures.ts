import type { fishing } from '@family-tree/plaza';

/**
 * 魚（と、海の底の物）の絵（#34）。原点を中心に、右向きで描く（左向きは呼ぶ側で裏返す）。
 * L は描く長さ（px）。形と模様は魚の表（packages/plaza の species.ts）の look で決まる。
 */

type Rgb = [number, number, number];

export function hex(color: string): Rgb {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function css([r, g, b]: Rgb, alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

const white: Rgb = [255, 255, 255];
const shade: Rgb = [20, 28, 44];

/** 描く長さ（m）。小さい魚も見えるよう大きめに、とても大きい魚は少しだけ小さめに描く。 */
export function drawnLength(length: number): number {
  const meters = Math.max(0.35, length / 100);
  return meters <= 1 ? meters * 1.6 : 1.6 + (meters - 1) * 0.6;
}

interface Paint {
  ctx: CanvasRenderingContext2D;
  look: fishing.FishLook;
  L: number;
  time: number;
  /** 暴れている・にげているときは、しっぽを速く振る。 */
  fast: boolean;
  /** 1匹ごとに、ゆれ方をずらす。 */
  seed: number;
}

/** 形ごとの描き方（ここにない形は、ふつうの魚の描き方で、体の高さだけ変える）。 */
const painters: Partial<Record<fishing.FishShape, (paint: Paint) => void>> = {
  octopus,
  squid,
  eel: (paint) => ribbon(paint, 0.075, false),
  long: (paint) => ribbon(paint, 0.05, true),
  ray,
  seahorse,
  turtle,
  round,
  sunfish,
  angler,
  boot,
  can,
  wood,
  chest,
};

/** 魚を描く（原点が体のまん中、右向き）。 */
export function paintCreature(
  ctx: CanvasRenderingContext2D,
  look: fishing.FishLook,
  L: number,
  time: number,
  options: { fast?: boolean; seed?: number } = {},
): void {
  const paint: Paint = { ctx, look, L, time, fast: options.fast ?? false, seed: options.seed ?? 0 };
  (painters[look.shape] ?? fish)(paint);
}

function wiggleOf(paint: Paint): number {
  return (
    Math.sin(paint.time / (paint.fast ? 55 : 170) + paint.seed * 1.7) * (paint.fast ? 0.3 : 0.16)
  );
}

/** からだの塗り（背は濃く、おなかは明るく。虹色・金色は光る）。 */
function bodyFill(paint: Paint, half: number): CanvasGradient {
  const { ctx, look, time, L } = paint;
  if (look.pattern === 'rainbow') {
    const gradient = ctx.createLinearGradient(-L * 0.45, 0, L * 0.45, 0);
    const shift = (time / 40) % 360;
    for (let stop = 0; stop <= 6; stop++) {
      gradient.addColorStop(stop / 6, `hsl(${(shift + stop * 55) % 360} 85% 68%)`);
    }
    return gradient;
  }
  const base = hex(look.color);
  const belly = look.belly ? hex(look.belly) : mix(base, white, 0.5);
  const gradient = ctx.createLinearGradient(0, -half, 0, half);
  if (look.pattern === 'gold') {
    const glint = 0.35 + Math.sin(time / 300) * 0.15;
    gradient.addColorStop(0, css(mix(base, [120, 80, 0], 0.3)));
    gradient.addColorStop(glint, css(mix(base, white, 0.55)));
    gradient.addColorStop(1, css(mix(base, [255, 230, 150], 0.4)));
    return gradient;
  }
  gradient.addColorStop(0, css(mix(base, shade, 0.2)));
  gradient.addColorStop(0.55, css(base));
  gradient.addColorStop(1, css(belly));
  return gradient;
}

function finColor(paint: Paint): string {
  if (paint.look.pattern === 'rainbow') return 'rgba(255, 255, 255, 0.7)';
  return css(mix(hex(paint.look.color), shade, 0.25));
}

function eye(ctx: CanvasRenderingContext2D, x: number, y: number, L: number, big = 1): void {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.6, L * 0.05 * big), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1b24';
  ctx.beginPath();
  ctx.arc(x + L * 0.01, y, Math.max(1, L * 0.028 * big), 0, Math.PI * 2);
  ctx.fill();
}

/** 模様（体の形にそって切り抜いてから描く）。 */
function marks(paint: Paint, half: number, length: number): void {
  const { ctx, look, L } = paint;
  const mark = look.mark ?? css(mix(hex(look.color), shade, 0.5));
  ctx.save();
  ctx.clip();
  ctx.fillStyle = mark;
  ctx.strokeStyle = mark;
  switch (look.pattern) {
    case 'spots':
      for (let index = 0; index < 9; index++) {
        const x = -length * 0.8 + ((index * 0.37) % 1) * length * 1.5;
        const y = -half * 0.7 + ((index * 0.61) % 1) * half * 0.9;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, L * 0.018), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'stripes':
      ctx.lineWidth = Math.max(1, L * 0.012);
      for (let index = 0; index < 6; index++) {
        const x = -length * 0.7 + index * length * 0.28;
        ctx.beginPath();
        ctx.moveTo(x, -half);
        ctx.quadraticCurveTo(x + length * 0.1, -half * 0.5, x, -half * 0.1);
        ctx.stroke();
      }
      break;
    case 'lines':
      ctx.lineWidth = Math.max(1.2, L * 0.02);
      ctx.beginPath();
      ctx.moveTo(-length, -half * 0.05);
      ctx.lineTo(length, -half * 0.15);
      ctx.stroke();
      break;
    case 'bands':
      for (const x of [-length * 0.55, -length * 0.05, length * 0.45]) {
        ctx.fillRect(x - L * 0.035, -half, L * 0.07, half * 2);
      }
      break;
    default:
      break;
  }
  ctx.restore();
}

/** ふつうの魚・細い魚・体の高い魚・平たい魚・カジキ。 */
function fish(paint: Paint): void {
  const { ctx, look, L } = paint;
  const wiggle = wiggleOf(paint);
  const tall =
    look.shape === 'slim'
      ? 0.13
      : look.shape === 'deep'
        ? 0.27
        : look.shape === 'flat'
          ? 0.11
          : look.shape === 'billfish'
            ? 0.14
            : 0.2;
  const length = L * (look.shape === 'billfish' ? 0.4 : 0.45);
  const half = L * tall;
  ctx.fillStyle = finColor(paint);
  // しっぽ（細い魚とカジキは二又）。
  const fork = look.shape === 'slim' || look.shape === 'billfish';
  ctx.beginPath();
  ctx.moveTo(-length * 0.9, 0);
  ctx.lineTo(-length * 1.45, -half * (fork ? 1.3 : 1.05) - wiggle * L * 0.3);
  if (fork) ctx.lineTo(-length * 1.2, -wiggle * L * 0.3);
  ctx.lineTo(-length * 1.45, half * (fork ? 1.3 : 1.05) - wiggle * L * 0.3);
  ctx.closePath();
  ctx.fill();
  // 背びれ（カジキは帆のように高い）。
  ctx.beginPath();
  if (look.shape === 'billfish') {
    ctx.moveTo(-length * 0.1, -half * 0.8);
    ctx.quadraticCurveTo(length * 0.1, -half * 3.2, length * 0.45, -half * 0.85);
  } else {
    ctx.moveTo(-length * 0.35, -half * 0.8);
    ctx.quadraticCurveTo(
      0,
      -half * (look.shape === 'deep' ? 1.45 : 1.6),
      length * 0.25,
      -half * 0.85,
    );
  }
  ctx.fill();
  if (look.shape === 'flat') {
    // 平たい魚は、体のまわりに、ひれがぐるりと付く。
    ctx.beginPath();
    ctx.ellipse(0, 0, length * 1.05, half * 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // カジキの、長いくちばし。
  if (look.shape === 'billfish') {
    ctx.strokeStyle = finColor(paint);
    ctx.lineWidth = Math.max(1.5, L * 0.018);
    ctx.beginPath();
    ctx.moveTo(length * 0.9, -half * 0.1);
    ctx.lineTo(length * 1.75, -half * 0.25);
    ctx.stroke();
  }
  // からだ。
  ctx.fillStyle = bodyFill(paint, half);
  ctx.beginPath();
  ctx.ellipse(0, 0, length, half, wiggle * 0.12, 0, Math.PI * 2);
  ctx.fill();
  if (look.pattern && look.pattern !== 'rainbow' && look.pattern !== 'gold') {
    ctx.beginPath();
    ctx.ellipse(0, 0, length, half, wiggle * 0.12, 0, Math.PI * 2);
    marks(paint, half, length);
  }
  // 胸びれ。
  ctx.fillStyle = finColor(paint);
  ctx.beginPath();
  ctx.ellipse(length * 0.25, half * 0.35, length * 0.16, half * 0.22, 0.6 + wiggle, 0, Math.PI * 2);
  ctx.fill();
  const eyeY = look.shape === 'flat' ? -half * 0.55 : -half * 0.25;
  eye(ctx, length * 0.62, eyeY, L, look.shape === 'deep' ? 1.15 : 1);
  if (look.shape === 'flat') eye(ctx, length * 0.45, -half * 0.75, L, 0.9);
}

/** まるいフグ。 */
function round(paint: Paint): void {
  const { ctx, L } = paint;
  const wiggle = wiggleOf(paint);
  const radius = L * 0.3;
  ctx.fillStyle = finColor(paint);
  ctx.beginPath();
  ctx.moveTo(-radius * 0.9, 0);
  ctx.lineTo(-radius * 1.5, -radius * 0.45 - wiggle * L * 0.2);
  ctx.lineTo(-radius * 1.5, radius * 0.45 - wiggle * L * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = bodyFill(paint, radius);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  marks(paint, radius, radius);
  // とげ。
  ctx.strokeStyle = finColor(paint);
  ctx.lineWidth = 1;
  for (let spike = 0; spike < 10; spike++) {
    const angle = (spike / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    ctx.lineTo(Math.cos(angle) * radius * 1.12, Math.sin(angle) * radius * 1.12);
    ctx.stroke();
  }
  eye(ctx, radius * 0.45, -radius * 0.3, L, 1.2);
}

/** マンボウ：高いまるい体に、上下の大きなひれ。しっぽはない。 */
function sunfish(paint: Paint): void {
  const { ctx, L } = paint;
  const wiggle = wiggleOf(paint);
  ctx.fillStyle = finColor(paint);
  ctx.beginPath();
  ctx.moveTo(-L * 0.1, -L * 0.25);
  ctx.lineTo(-L * 0.25, -L * (0.62 + wiggle * 0.2));
  ctx.lineTo(-L * 0.02, -L * 0.28);
  ctx.moveTo(-L * 0.1, L * 0.25);
  ctx.lineTo(-L * 0.25, L * (0.62 - wiggle * 0.2));
  ctx.lineTo(-L * 0.02, L * 0.28);
  ctx.fill();
  ctx.fillStyle = bodyFill(paint, L * 0.33);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.34, L * 0.33, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = finColor(paint);
  ctx.beginPath();
  ctx.ellipse(-L * 0.33, 0, L * 0.05, L * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  eye(ctx, L * 0.2, -L * 0.08, L, 0.8);
}

/** タコ：丸い頭と、ゆれる8本の足。 */
function octopus(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  ctx.strokeStyle = css(base);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, L * 0.07);
  for (let leg = 0; leg < 8; leg++) {
    const lx = -L * 0.2 + (leg / 7) * L * 0.4;
    ctx.beginPath();
    ctx.moveTo(lx, L * 0.05);
    ctx.quadraticCurveTo(
      lx + Math.sin(time / 200 + leg) * L * 0.12,
      L * 0.25,
      lx + Math.sin(time / 260 + leg * 1.3) * L * 0.18,
      L * 0.42,
    );
    ctx.stroke();
  }
  ctx.fillStyle = css(base);
  ctx.beginPath();
  ctx.ellipse(0, -L * 0.1, L * 0.26, L * 0.22, wiggleOf(paint) * 0.3, 0, Math.PI * 2);
  ctx.fill();
  eye(ctx, L * 0.1, -L * 0.08, L);
}

/** イカ：とがった胴を前にして泳ぎ、足はうしろにたなびく。 */
function squid(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  ctx.strokeStyle = css(mix(base, shade, 0.1));
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, L * 0.035);
  for (let arm = 0; arm < 8; arm++) {
    const spread = (arm - 3.5) * L * 0.025;
    ctx.beginPath();
    ctx.moveTo(-L * 0.12, spread * 0.5);
    ctx.quadraticCurveTo(
      -L * 0.3,
      spread + Math.sin(time / 220 + arm) * L * 0.04,
      -L * 0.46,
      spread * 1.6 + Math.sin(time / 300 + arm) * L * 0.05,
    );
    ctx.stroke();
  }
  // 長い2本の触腕。
  ctx.lineWidth = Math.max(1, L * 0.018);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-L * 0.12, side * L * 0.02);
    ctx.quadraticCurveTo(
      -L * 0.4,
      side * L * 0.1,
      -L * 0.62,
      side * L * 0.06 + Math.sin(time / 250) * L * 0.04,
    );
    ctx.stroke();
  }
  ctx.fillStyle = bodyFill(paint, L * 0.1);
  ctx.beginPath();
  ctx.moveTo(-L * 0.12, -L * 0.09);
  ctx.quadraticCurveTo(L * 0.3, -L * 0.11, L * 0.46, 0);
  ctx.quadraticCurveTo(L * 0.3, L * 0.11, -L * 0.12, L * 0.09);
  ctx.closePath();
  ctx.fill();
  // 先のひれ。
  ctx.fillStyle = css(mix(base, white, 0.25), 0.85);
  ctx.beginPath();
  ctx.moveTo(L * 0.22, 0);
  ctx.lineTo(L * 0.4, -L * 0.13);
  ctx.lineTo(L * 0.46, 0);
  ctx.lineTo(L * 0.4, L * 0.13);
  ctx.closePath();
  ctx.fill();
  eye(ctx, -L * 0.06, -L * 0.03, L, 1.1);
}

/** ウツボ（太め）とリュウグウノツカイ（細長く、赤いたてがみ）。 */
function ribbon(paint: Paint, thick: number, crest: boolean): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  const steps = 18;
  const points: [number, number][] = [];
  for (let step = 0; step <= steps; step++) {
    const t = step / steps;
    const x = L * (0.5 - t);
    const y = Math.sin(time / 260 + t * 7 + paint.seed) * L * 0.05 * t;
    points.push([x, y]);
  }
  const width = (t: number) => L * thick * (t < 0.15 ? 0.7 + t * 2 : 1 - (t - 0.15) * 0.8);
  if (crest) {
    // 背中の赤いたてがみ。
    ctx.strokeStyle = look.mark ?? '#e0404a';
    ctx.lineWidth = Math.max(1.5, L * 0.012);
    ctx.beginPath();
    for (const [index, [x, y]] of points.entries()) {
      const t = index / steps;
      const top = y - width(t) - L * 0.02 - Math.sin(time / 120 + index) * L * 0.006;
      if (index === 0) ctx.moveTo(x - L * 0.02, top - L * 0.06);
      else ctx.lineTo(x, top);
    }
    ctx.stroke();
  }
  ctx.fillStyle = bodyFill(paint, L * thick);
  ctx.beginPath();
  for (const [index, [x, y]] of points.entries()) {
    const w = width(index / steps);
    if (index === 0) ctx.moveTo(x, y - w);
    else ctx.lineTo(x, y - w);
  }
  for (let index = points.length - 1; index >= 0; index--) {
    const [x, y] = points[index]!;
    ctx.lineTo(x, y + width(index / steps));
  }
  ctx.closePath();
  ctx.fill();
  if (look.pattern === 'spots') {
    ctx.beginPath();
    for (const [index, [x, y]] of points.entries()) {
      const w = width(index / steps);
      if (index === 0) ctx.moveTo(x, y - w);
      else ctx.lineTo(x, y - w);
    }
    for (let index = points.length - 1; index >= 0; index--) {
      const [x, y] = points[index]!;
      ctx.lineTo(x, y + width(index / steps));
    }
    ctx.closePath();
    marks(paint, L * thick, L * 0.5);
  }
  eye(ctx, L * 0.44, -L * thick * 0.35, L, 0.8);
  if (!crest) {
    // ウツボの口。
    ctx.strokeStyle = css(mix(base, shade, 0.6));
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(L * 0.5, 0);
    ctx.lineTo(L * 0.4, L * thick * 0.25);
    ctx.stroke();
  }
}

/** エイ：ひし形の体と、長いしっぽ（少し上から見る）。 */
function ray(paint: Paint): void {
  const { ctx, L, time } = paint;
  const flap = Math.sin(time / 300 + paint.seed) * L * 0.04;
  ctx.strokeStyle = finColor(paint);
  ctx.lineWidth = Math.max(1.5, L * 0.015);
  ctx.beginPath();
  ctx.moveTo(-L * 0.15, 0);
  ctx.quadraticCurveTo(-L * 0.4, Math.sin(time / 400) * L * 0.05, -L * 0.62, 0);
  ctx.stroke();
  ctx.fillStyle = bodyFill(paint, L * 0.16);
  ctx.beginPath();
  ctx.moveTo(L * 0.28, 0);
  ctx.quadraticCurveTo(L * 0.05, -L * 0.1 - flap, -L * 0.05, -L * 0.2 - flap);
  ctx.quadraticCurveTo(-L * 0.15, -L * 0.05, -L * 0.2, 0);
  ctx.quadraticCurveTo(-L * 0.15, L * 0.05, -L * 0.05, L * 0.2 + flap);
  ctx.quadraticCurveTo(L * 0.05, L * 0.1 + flap, L * 0.28, 0);
  ctx.fill();
  eye(ctx, L * 0.14, -L * 0.04, L, 0.7);
  eye(ctx, L * 0.14, L * 0.04, L, 0.7);
}

/** タツノオトシゴ（立って泳ぐ。L は背の高さ）。 */
function seahorse(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  const sway = Math.sin(time / 500 + paint.seed) * L * 0.02;
  ctx.fillStyle = css(base);
  ctx.strokeStyle = css(base);
  ctx.lineCap = 'round';
  // 巻いたしっぽ。
  ctx.lineWidth = Math.max(1.5, L * 0.07);
  ctx.beginPath();
  ctx.moveTo(-L * 0.05 + sway, L * 0.1);
  ctx.quadraticCurveTo(-L * 0.12, L * 0.38, L * 0.04, L * 0.42);
  ctx.quadraticCurveTo(L * 0.12, L * 0.36, L * 0.04, L * 0.3);
  ctx.stroke();
  // 体と頭。
  ctx.beginPath();
  ctx.ellipse(sway, -L * 0.02, L * 0.1, L * 0.2, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(L * 0.06 + sway, -L * 0.25, L * 0.08, L * 0.07, 0.3, 0, Math.PI * 2);
  ctx.fill();
  // 口先。
  ctx.lineWidth = Math.max(1.5, L * 0.045);
  ctx.beginPath();
  ctx.moveTo(L * 0.1 + sway, -L * 0.25);
  ctx.lineTo(L * 0.26 + sway, -L * 0.22);
  ctx.stroke();
  // 背びれ。
  ctx.fillStyle = css(mix(base, white, 0.4), 0.8);
  ctx.beginPath();
  ctx.ellipse(-L * 0.1 + sway, 0, L * 0.04, L * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  eye(ctx, L * 0.07 + sway, -L * 0.27, L, 0.7);
}

/** ウミガメ：こうらと、頭と、4つのひれ。 */
function turtle(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  const paddle = Math.sin(time / 400 + paint.seed) * 0.4;
  ctx.fillStyle = css(mix(base, white, 0.25));
  for (const [x, y, angle] of [
    [L * 0.18, L * 0.1, 0.6 + paddle],
    [-L * 0.2, L * 0.09, -0.5 - paddle],
    [L * 0.18, -L * 0.06, -0.6 - paddle],
    [-L * 0.2, -L * 0.05, 0.5 + paddle],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, L * 0.16, L * 0.05, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(L * 0.34, -L * 0.02, L * 0.09, L * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  const shell = ctx.createLinearGradient(0, -L * 0.18, 0, L * 0.12);
  shell.addColorStop(0, css(mix(base, shade, 0.2)));
  shell.addColorStop(1, css(look.belly ? hex(look.belly) : mix(base, white, 0.4)));
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.3, L * 0.16, 0, Math.PI, 0);
  ctx.ellipse(0, 0, L * 0.3, L * 0.07, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = css(mix(base, shade, 0.45));
  ctx.lineWidth = 1;
  for (const x of [-L * 0.12, L * 0.02, L * 0.14]) {
    ctx.beginPath();
    ctx.moveTo(x, -L * 0.13);
    ctx.lineTo(x + L * 0.03, 0);
    ctx.stroke();
  }
  eye(ctx, L * 0.38, -L * 0.04, L, 0.6);
}

/** チョウチンアンコウ：大きな口と、光るちょうちん。 */
function angler(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  const glow = 0.6 + Math.sin(time / 300 + paint.seed) * 0.3;
  const bulb = { x: L * 0.42, y: -L * 0.36 };
  const halo = ctx.createRadialGradient(bulb.x, bulb.y, 0, bulb.x, bulb.y, L * 0.3);
  halo.addColorStop(0, `rgba(190, 255, 240, ${0.55 * glow})`);
  halo.addColorStop(1, 'rgba(190, 255, 240, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(bulb.x - L * 0.3, bulb.y - L * 0.3, L * 0.6, L * 0.6);
  ctx.strokeStyle = css(mix(base, white, 0.2));
  ctx.lineWidth = Math.max(1, L * 0.015);
  ctx.beginPath();
  ctx.moveTo(L * 0.05, -L * 0.22);
  ctx.quadraticCurveTo(L * 0.25, -L * 0.5, bulb.x, bulb.y);
  ctx.stroke();
  ctx.fillStyle = `rgba(210, 255, 245, ${glow})`;
  ctx.beginPath();
  ctx.arc(bulb.x, bulb.y, Math.max(2, L * 0.04), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = finColor(paint);
  ctx.beginPath();
  ctx.moveTo(-L * 0.25, 0);
  ctx.lineTo(-L * 0.45, -L * 0.1);
  ctx.lineTo(-L * 0.45, L * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = css(base);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.3, L * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  // 口と歯。
  ctx.fillStyle = '#12090f';
  ctx.beginPath();
  ctx.moveTo(L * 0.3, -L * 0.02);
  ctx.lineTo(L * 0.1, L * 0.06);
  ctx.lineTo(L * 0.28, L * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4f0e8';
  for (let tooth = 0; tooth < 4; tooth++) {
    const x = L * (0.14 + tooth * 0.04);
    ctx.beginPath();
    ctx.moveTo(x, L * 0.035 + tooth * L * 0.005);
    ctx.lineTo(x + L * 0.012, L * 0.07);
    ctx.lineTo(x + L * 0.024, L * 0.04 + tooth * L * 0.005);
    ctx.fill();
  }
  eye(ctx, L * 0.12, -L * 0.1, L, 0.6);
}

/** 長靴。 */
function boot(paint: Paint): void {
  const { ctx, look, L } = paint;
  const base = hex(look.color);
  ctx.fillStyle = css(base);
  ctx.beginPath();
  ctx.moveTo(-L * 0.18, -L * 0.45);
  ctx.lineTo(L * 0.06, -L * 0.45);
  ctx.lineTo(L * 0.06, L * 0.02);
  ctx.quadraticCurveTo(L * 0.36, L * 0.04, L * 0.38, L * 0.18);
  ctx.lineTo(L * 0.38, L * 0.26);
  ctx.lineTo(-L * 0.18, L * 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = css(mix(base, white, 0.25));
  ctx.fillRect(-L * 0.2, -L * 0.5, L * 0.28, L * 0.07);
  ctx.fillStyle = css(mix(base, shade, 0.5));
  ctx.fillRect(-L * 0.18, L * 0.21, L * 0.56, L * 0.05);
}

/** 空き缶。 */
function can(paint: Paint): void {
  const { ctx, look, L } = paint;
  const base = hex(look.color);
  const w = L * 0.3;
  const h = L * 0.52;
  const body = ctx.createLinearGradient(-w, 0, w, 0);
  body.addColorStop(0, css(mix(base, shade, 0.35)));
  body.addColorStop(0.45, css(mix(base, white, 0.3)));
  body.addColorStop(1, css(mix(base, shade, 0.2)));
  ctx.fillStyle = body;
  ctx.fillRect(-w, -h / 2, w * 2, h);
  ctx.fillStyle = '#d8dde4';
  ctx.beginPath();
  ctx.ellipse(0, -h / 2, w, L * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(-w, -L * 0.04, w * 2, L * 0.1);
}

/** 流木。 */
function wood(paint: Paint): void {
  const { ctx, look, L } = paint;
  const base = hex(look.color);
  ctx.strokeStyle = css(mix(base, shade, 0.2));
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, L * 0.04);
  ctx.beginPath();
  ctx.moveTo(L * 0.1, -L * 0.04);
  ctx.lineTo(L * 0.22, -L * 0.16);
  ctx.moveTo(-L * 0.2, L * 0.03);
  ctx.lineTo(-L * 0.3, L * 0.13);
  ctx.stroke();
  ctx.fillStyle = css(base);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.48, L * 0.07, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = css(mix(base, shade, 0.45));
  ctx.lineWidth = 1;
  for (const x of [-L * 0.25, L * 0.05, L * 0.3]) {
    ctx.beginPath();
    ctx.ellipse(x, 0, L * 0.03, L * 0.02, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 宝箱（金のふちどりが光る）。 */
function chest(paint: Paint): void {
  const { ctx, look, L, time } = paint;
  const base = hex(look.color);
  const w = L * 0.45;
  const h = L * 0.3;
  ctx.fillStyle = css(base);
  ctx.fillRect(-w, -h * 0.35, w * 2, h);
  ctx.fillStyle = css(mix(base, white, 0.15));
  ctx.beginPath();
  ctx.moveTo(-w, -h * 0.35);
  ctx.quadraticCurveTo(0, -h * 1.15, w, -h * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-w, -h * 0.4, w * 2, h * 0.1);
  ctx.fillRect(-w * 0.12, -h * 0.4, w * 0.24, h * 0.5);
  ctx.fillRect(-w, -h * 0.35, w * 0.08, h);
  ctx.fillRect(w * 0.92, -h * 0.35, w * 0.08, h);
  // きらり。
  const twinkle = Math.max(0, Math.sin(time / 350 + paint.seed));
  if (twinkle > 0.2) {
    ctx.fillStyle = `rgba(255, 250, 210, ${twinkle})`;
    const x = w * 0.55;
    const y = -h * 0.7;
    const r = L * 0.06 * twinkle;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 2);
    ctx.lineTo(x + r * 0.4, y - r * 0.4);
    ctx.lineTo(x + r * 2, y);
    ctx.lineTo(x + r * 0.4, y + r * 0.4);
    ctx.lineTo(x, y + r * 2);
    ctx.lineTo(x - r * 0.4, y + r * 0.4);
    ctx.lineTo(x - r * 2, y);
    ctx.lineTo(x - r * 0.4, y - r * 0.4);
    ctx.closePath();
    ctx.fill();
  }
}
