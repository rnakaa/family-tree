import { fishing } from '@family-tree/plaza';

/**
 * 釣り場の絵（#33）。Canvas 2D で、横から見た海の中を描く。
 * 魚の動きや釣れたかどうかはサーバーが決め、ここは届いた状態（を画面でなめらかにしたもの）を描くだけ。
 *
 * 座標はルールと同じ：x は岸（桟橋の先）からの距離（m、右が沖）、y は水面からの深さ（m、下が正）。
 */

export interface SceneFish {
  id: number;
  species: string;
  x: number;
  y: number;
  /** 向き（右へ泳いでいれば正）。 */
  vx: number;
  /** cm */
  length: number;
  mode: fishing.Fish['mode'];
  /** 出てきたばかりの魚は、少しずつ見えてくる（0〜1）。 */
  alpha: number;
}

export interface Scene {
  /** エサ（投げる前は null）。 */
  bait: { x: number; y: number } | null;
  fish: SceneFish[];
  phase: fishing.FishingPhase;
  /** ひっぱり合いの進み具合（0〜1）。 */
  progress: number;
  /** 力をためているとき：落ちる場所（m）。 */
  aim: number | null;
  /** エサが水に落ちたところ（ms は落ちてからの時間）。 */
  splash: { x: number; ms: number } | null;
  /** 釣り人の服の色（アバターの色）。 */
  color: string;
}

export interface Camera {
  x: number;
  y: number;
  /** 1m の画面の大きさ（px）。 */
  scale: number;
}

type Rgb = [number, number, number];

function hex(color: string): Rgb {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function css([r, g, b]: Rgb, alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

/** 深さごとの水の色（浅いと明るい青、深いと暗い紺）。 */
const waterStops: [number, Rgb][] = [
  [0, hex('#7fcde6')],
  [3, hex('#3c95c4')],
  [8, hex('#175a8a')],
  [16, hex('#06233f')],
];

function waterColor(depth: number): Rgb {
  if (depth <= 0) return waterStops[0]![1];
  for (let index = 1; index < waterStops.length; index++) {
    const [to, color] = waterStops[index]!;
    const [from, previous] = waterStops[index - 1]!;
    if (depth <= to) return mix(previous, color, (depth - from) / (to - from));
  }
  return waterStops.at(-1)![1];
}

/** 決まった乱数（同じ場所なら、いつも同じ値）。 */
function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** なめらかな起伏（奥の岩場の形）。 */
function ridge(u: number): number {
  return Math.sin(u * 0.55) * 0.9 + Math.sin(u * 1.37 + 1.3) * 0.45 + Math.sin(u * 3.1) * 0.15;
}

/** 竿の先（釣り糸の出るところ）。 */
export const ROD_TIP = { x: 0.35, y: -2.35 };

/** 描く魚の長さ（m）。小さい魚も見えるよう、本当より大きめに描く。 */
export function drawnLength(length: number): number {
  return Math.max(0.35, length / 100) * 1.6;
}

/** カメラの行き先：投げる前は岸と投げられる範囲、投げたあとはエサを真ん中に。 */
export function cameraFor(scene: Scene, width: number, height: number, reach: number): Camera {
  if (!scene.bait) {
    // 投げる前：桟橋から、とどく所までを横いっぱいに（横長の画面では、奥の灯台も入れる）。
    // 水面は上から4割あたりに置く（空ばかりにならないように）。
    const left = width > height ? 4.5 : 2.2;
    const scale = Math.max(14, Math.min(width / (reach + left + 1), height / 7));
    return { x: (reach - left + 1) / 2, y: (height * 0.1) / scale, scale };
  }
  const scale = Math.max(26, Math.min(width, height) / 8.5);
  // 水面の近くでも、空が画面の3分の1を超えないようにする。
  return { x: scene.bait.x, y: Math.max(scene.bait.y, height / 6 / scale), scale };
}

export function drawScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: Scene,
  camera: Camera,
  time: number,
): void {
  const { scale } = camera;
  const toX = (x: number) => (x - camera.x) * scale + width / 2;
  const toY = (y: number) => (y - camera.y) * scale + height / 2;
  const fromX = (sx: number) => camera.x + (sx - width / 2) / scale;
  const topDepth = camera.y - height / 2 / scale;
  const bottomDepth = camera.y + height / 2 / scale;
  const surfaceY = toY(0);

  // 水（深いほど暗い）。
  const water = ctx.createLinearGradient(0, Math.max(0, surfaceY), 0, height);
  water.addColorStop(0, css(waterColor(Math.max(0, topDepth))));
  water.addColorStop(1, css(waterColor(bottomDepth)));
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, width, height);

  // 奥の層：遠くの岩場（手前よりゆっくり動いて、奥行きを出す）。岸の近くでは低く、なだらか。
  const far = waterColor(bottomDepth);
  for (const [rise, parallax, alpha] of [
    [0.62, 0.35, 0.35],
    [0.8, 0.6, 0.5],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let sx = 0; sx <= width + 12; sx += 12) {
      const u = camera.x * parallax + (sx - width / 2) / scale;
      const bed = fishing.seabedDepth(fromX(sx));
      const depth = bed * rise + ridge(u) * Math.min(1.2, bed / 4);
      ctx.lineTo(sx, toY(Math.max(0.3, depth)));
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = css(mix(far, [4, 20, 40], 0.35), alpha);
    ctx.fill();
  }

  // 水面より上（空と雲と、岬の灯台）。
  if (surfaceY > 0) drawSky(ctx, toX, surfaceY, scale, width, time);

  // 水面から差しこむ光。
  if (surfaceY > -5 * scale && surfaceY < height) {
    for (let index = 0; index < 6; index++) {
      const wx = Math.floor(fromX(0) / 2.4) * 2.4 + index * 2.4;
      const sx = toX(wx + Math.sin(time / 2200 + wx) * 0.4);
      const beam = ctx.createLinearGradient(0, surfaceY, 0, surfaceY + 5 * scale);
      beam.addColorStop(0, 'rgba(255, 255, 240, 0.16)');
      beam.addColorStop(1, 'rgba(255, 255, 240, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx - 0.2 * scale, surfaceY);
      ctx.lineTo(sx + 0.3 * scale, surfaceY);
      ctx.lineTo(sx + 1.4 * scale, surfaceY + 5 * scale);
      ctx.lineTo(sx + 0.2 * scale, surfaceY + 5 * scale);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 水の中のちり。
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  for (let cell = Math.floor(fromX(0)); cell <= Math.ceil(fromX(width)); cell++) {
    for (let row = Math.max(0, Math.floor(topDepth)); row <= Math.ceil(bottomDepth); row++) {
      const seed = cell * 31 + row * 17;
      const wx = cell + noise(seed);
      const wy = row + noise(seed + 5) + Math.sin(time / 1800 + seed) * 0.05;
      if (wy <= 0.1) continue;
      const size = noise(seed + 2) < 0.2 ? 3 : 2;
      ctx.fillRect(toX(wx), toY(wy), size, size);
    }
  }

  drawSeabed(ctx, toX, toY, fromX, scale, width, height, camera, time);

  // 波打つ水面。
  if (surfaceY > -20 && surfaceY < height + 20) {
    ctx.beginPath();
    ctx.moveTo(0, surfaceY);
    for (let sx = 0; sx <= width + 8; sx += 8) {
      ctx.lineTo(sx, surfaceY + Math.sin(fromX(sx) * 2.1 + time / 450) * 0.06 * scale);
    }
    ctx.lineTo(width, surfaceY + 5);
    ctx.lineTo(0, surfaceY + 5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fill();
  }

  // 桟橋と釣り人。
  if (toX(0) > -1) drawPier(ctx, toX, toY, scale, scene, time);

  // 落ちる場所のしるし（力をためているとき）。
  if (scene.aim !== null) {
    const ax = toX(scene.aim);
    const tipX = toX(ROD_TIP.x);
    const tipY = toY(ROD_TIP.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + ax) / 2, tipY - (0.8 + scene.aim * 0.2) * scale, ax, surfaceY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 224, 102, 0.9)';
    ctx.beginPath();
    ctx.ellipse(ax, surfaceY, 0.35 * scale, 0.1 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 水しぶき（落ちたところの輪）。
  if (scene.splash && scene.splash.ms < 900) {
    const t = scene.splash.ms / 900;
    const sx = toX(scene.splash.x);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - t)})`;
    ctx.lineWidth = 2;
    for (const ring of [1, 0.6]) {
      ctx.beginPath();
      ctx.ellipse(
        sx,
        surfaceY,
        (0.2 + t * ring) * scale,
        (0.06 + t * ring * 0.25) * scale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(255, 255, 255, ${0.8 * (1 - t)})`;
    for (let drop = 0; drop < 6; drop++) {
      const angle = Math.PI * (0.15 + (drop / 5) * 0.7);
      const reach = t * (0.5 + noise(drop) * 0.4) * scale;
      ctx.beginPath();
      ctx.arc(
        sx + Math.cos(angle) * reach,
        surfaceY - Math.sin(angle) * reach + t * t * 0.8 * scale,
        2.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  // 釣り糸とエサ。
  if (scene.bait) drawLine(ctx, toX, toY, scale, scene, scene.bait, time);

  // 魚。
  for (const fish of scene.fish) {
    drawFish(ctx, toX(fish.x), toY(fish.y), scale, fish, time, width, height);
  }

  // 深い所では、エサのまわりだけが明るい（エサの目線）。
  const dark = Math.min(0.6, Math.max(0, (camera.y - 2.5) / 12));
  if (dark > 0.01 && scene.bait) {
    const cx = toX(scene.bait.x);
    const cy = toY(scene.bait.y);
    const light = ctx.createRadialGradient(
      cx,
      cy,
      scale * 1.2,
      cx,
      cy,
      Math.max(width, height) * 0.75,
    );
    light.addColorStop(0, 'rgba(2, 10, 24, 0)');
    light.addColorStop(1, `rgba(2, 10, 24, ${dark})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawSky(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  surfaceY: number,
  scale: number,
  width: number,
  time: number,
): void {
  const sky = ctx.createLinearGradient(0, 0, 0, surfaceY);
  sky.addColorStop(0, '#9fd6f5');
  sky.addColorStop(1, '#fdf1d6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, surfaceY);
  // 雲（ゆっくり流れる）。
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  const span = width * 1.4;
  for (let index = 0; index < 4; index++) {
    const cx = ((noise(index) * span + time * 0.006 * (1 + index * 0.3)) % span) - width * 0.2;
    const cy = surfaceY * (0.18 + noise(index + 7) * 0.4);
    const size = 18 + noise(index + 3) * 26;
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 1.8, size * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + size * 0.7, cy - size * 0.3, size, size * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 岬と灯台（桟橋の奥。遠くにあるので小さめ）。
  const cape = toX(-4);
  ctx.fillStyle = '#7d9c66';
  ctx.beginPath();
  ctx.ellipse(cape, surfaceY, 3.6 * scale, 0.95 * scale, 0, Math.PI, 0);
  ctx.fill();
  const tower = toX(-3.1);
  const base = surfaceY - 0.7 * scale;
  const unit = scale * 0.75;
  ctx.fillStyle = '#f6f1e7';
  ctx.fillRect(tower - 0.3 * unit, base - 2.8 * unit, 0.6 * unit, 2.8 * unit);
  ctx.fillStyle = '#d65a4a';
  ctx.fillRect(tower - 0.3 * unit, base - 1.9 * unit, 0.6 * unit, 0.4 * unit);
  ctx.fillRect(tower - 0.38 * unit, base - 3.1 * unit, 0.76 * unit, 0.3 * unit);
  ctx.fillStyle = '#ffd86b';
  ctx.beginPath();
  ctx.arc(tower, base - 3.35 * unit, 0.22 * unit, 0, Math.PI * 2);
  ctx.fill();
  // 灯台の光（ゆっくり点滅）。
  const glow = 0.25 + Math.max(0, Math.sin(time / 900)) * 0.35;
  const halo = ctx.createRadialGradient(
    tower,
    base - 3.35 * unit,
    0,
    tower,
    base - 3.35 * unit,
    unit * 1.4,
  );
  halo.addColorStop(0, `rgba(255, 230, 140, ${glow})`);
  halo.addColorStop(1, 'rgba(255, 230, 140, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(tower - unit * 1.4, base - 4.75 * unit, unit * 2.8, unit * 2.8);
}

function drawSeabed(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  fromX: (sx: number) => number,
  scale: number,
  width: number,
  height: number,
  camera: Camera,
  time: number,
): void {
  // 砂。
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let sx = 0; sx <= width + 6; sx += 6) {
    ctx.lineTo(sx, toY(fishing.seabedDepth(fromX(sx))));
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  const sand = ctx.createLinearGradient(0, toY(camera.y), 0, height);
  sand.addColorStop(0, '#c9ae78');
  sand.addColorStop(1, '#6f5a3a');
  ctx.fillStyle = sand;
  ctx.fill();
  // 岩。
  ctx.fillStyle = '#5d5a55';
  for (let wx = Math.floor(fromX(0) / 2.1) * 2.1; wx < fromX(width) + 2; wx += 2.1) {
    if (noise(wx + 40) < 0.6) continue;
    const size = 0.35 + noise(wx + 41) * 0.5;
    ctx.beginPath();
    ctx.ellipse(
      toX(wx),
      toY(fishing.seabedDepth(wx)),
      size * scale,
      size * 0.6 * scale,
      0,
      Math.PI,
      0,
    );
    ctx.fill();
  }
  // ゆれる海藻。
  ctx.lineWidth = Math.max(2, 0.08 * scale);
  ctx.lineCap = 'round';
  for (let wx = Math.floor(fromX(0) / 1.3) * 1.3; wx < fromX(width) + 1; wx += 1.3) {
    if (noise(wx) < 0.45) continue;
    const bed = fishing.seabedDepth(wx);
    const tall = 0.5 + noise(wx + 3) * 1.2;
    ctx.strokeStyle = noise(wx + 9) < 0.5 ? '#3f8a4f' : '#6aa84f';
    ctx.beginPath();
    ctx.moveTo(toX(wx), toY(bed));
    for (let part = 1; part <= 6; part++) {
      const rise = (tall * part) / 6;
      const sway = Math.sin(time / 900 + wx * 3 + part * 0.6) * 0.12 * (part / 6);
      ctx.lineTo(toX(wx + sway), toY(bed - rise));
    }
    ctx.stroke();
  }
}

function drawPier(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  scene: Scene,
  time: number,
): void {
  // 杭と板。
  ctx.fillStyle = '#6b4a2e';
  for (const post of [-0.3, -1.6, -2.9, -4.2]) {
    ctx.fillRect(toX(post), toY(-0.75), 0.2 * scale, (fishing.seabedDepth(0) + 0.75) * scale);
  }
  ctx.fillStyle = '#8a6240';
  ctx.fillRect(toX(-6), toY(-1), 6.1 * scale, 0.28 * scale);
  ctx.fillStyle = '#a57a52';
  ctx.fillRect(toX(-6), toY(-1), 6.1 * scale, 0.07 * scale);

  // 釣り人（桟橋の先に座って、竿を持つ）。
  const bob = Math.sin(time / 700) * 0.02;
  const hip = { x: -0.75, y: -1.05 };
  ctx.fillStyle = '#3a3f55';
  ctx.beginPath();
  ctx.roundRect(toX(hip.x - 0.1), toY(hip.y - 0.1), 0.75 * scale, 0.18 * scale, 0.08 * scale);
  ctx.fill();
  ctx.fillRect(toX(hip.x + 0.52), toY(hip.y - 0.1), 0.16 * scale, 0.6 * scale);
  ctx.fillStyle = scene.color;
  ctx.beginPath();
  ctx.roundRect(
    toX(hip.x - 0.22),
    toY(hip.y - 0.95 + bob),
    0.44 * scale,
    0.9 * scale,
    0.18 * scale,
  );
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(toX(hip.x), toY(hip.y - 1.18 + bob), 0.24 * scale, 0, Math.PI * 2);
  ctx.fill();
  // 麦わら帽子。
  ctx.fillStyle = '#e8c56a';
  ctx.beginPath();
  ctx.ellipse(toX(hip.x), toY(hip.y - 1.3 + bob), 0.38 * scale, 0.08 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(toX(hip.x), toY(hip.y - 1.36 + bob), 0.2 * scale, 0.14 * scale, 0, Math.PI, 0);
  ctx.fill();
  // 竿（ひっぱり合いでは、しなる）。
  const bend = scene.phase === 'fight' ? 0.35 + Math.sin(time / 90) * 0.06 : 0;
  ctx.strokeStyle = '#3b2a1a';
  ctx.lineWidth = Math.max(2, 0.06 * scale);
  ctx.beginPath();
  ctx.moveTo(toX(hip.x + 0.2), toY(hip.y - 0.55 + bob));
  ctx.quadraticCurveTo(
    toX((hip.x + ROD_TIP.x) / 2 + bend * 0.3),
    toY((hip.y + ROD_TIP.y) / 2 - 0.4 + bend * 0.2),
    toX(ROD_TIP.x),
    toY(ROD_TIP.y + bend),
  );
  ctx.stroke();
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  scene: Scene,
  bait: { x: number; y: number },
  time: number,
): void {
  const shake =
    scene.phase === 'bite'
      ? Math.sin(time / 28) * 0.08
      : scene.phase === 'nibble'
        ? Math.sin(time / 60) * 0.035
        : 0;
  const bx = toX(bait.x + shake);
  const by = toY(bait.y);
  const tight = scene.phase === 'fight';
  const tipX = toX(ROD_TIP.x);
  const tipY = toY(ROD_TIP.y + (tight ? 0.35 : 0));
  const surfaceY = toY(0);
  // 水面までは、たるんだ糸。水の中では、まっすぐエサへ。ひっぱり合いでは張って、あぶないと赤くなる。
  const danger = tight ? Math.max(0, 1 - scene.progress * 2) : 0;
  ctx.strokeStyle = tight
    ? css(mix([245, 245, 245], [255, 90, 90], danger))
    : 'rgba(245, 245, 245, 0.9)';
  ctx.lineWidth = tight ? 1.6 : 1.1;
  const underwater = bait.y > 0.05;
  const entryX = underwater ? toX(bait.x * 0.92 + shake) : bx;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  if (underwater) {
    const sag = tight ? (tipY + surfaceY) / 2 : surfaceY - 0.2 * scale;
    ctx.quadraticCurveTo((tipX + entryX) / 2, sag, entryX, surfaceY);
    ctx.lineTo(bx, by);
  } else {
    ctx.quadraticCurveTo((tipX + bx) / 2, Math.max(tipY, by) - (tight ? 0 : 0.8 * scale), bx, by);
  }
  ctx.stroke();
  // 浮き（水面）。つつかれるとゆれ、食いつかれると沈む。
  if (underwater) {
    const dip =
      scene.phase === 'bite'
        ? 0.18
        : scene.phase === 'nibble'
          ? Math.abs(Math.sin(time / 120)) * 0.08
          : 0;
    const fy = surfaceY + dip * scale - 0.05 * scale;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(entryX, fy, 0.1 * scale, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#e5484d';
    ctx.beginPath();
    ctx.arc(entryX, fy, 0.1 * scale, 0, Math.PI);
    ctx.fill();
  }
  // おもり・針・ミミズ。
  ctx.fillStyle = '#7d8590';
  ctx.beginPath();
  ctx.arc(bx, by - 0.2 * scale, 0.06 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9ced6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(bx, by + 0.05 * scale, 0.09 * scale, 0, Math.PI);
  ctx.stroke();
  ctx.fillStyle = '#e88a9c';
  for (let bead = 0; bead < 5; bead++) {
    ctx.beginPath();
    ctx.arc(
      bx + Math.sin(time / 200 + bead) * 0.05 * scale,
      by + (0.02 + bead * 0.055) * scale,
      0.05 * scale,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // 沈んでいるあいだは、泡が上る。
  if (scene.phase === 'sinking') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let bubble = 0; bubble < 4; bubble++) {
      const rise = ((time / 600 + bubble * 0.25) % 1) * 0.9;
      ctx.beginPath();
      ctx.arc(
        bx + Math.sin(time / 150 + bubble) * 3,
        by - rise * scale,
        2 + bubble * 0.4,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  if (scene.phase === 'bite') {
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = 'rgba(80, 50, 0, 0.6)';
    ctx.lineWidth = 3;
    ctx.font = `900 ${Math.round(0.8 * scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeText('!', bx, by - 0.45 * scale);
    ctx.fillText('!', bx, by - 0.45 * scale);
  }
}

function drawFish(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  scale: number,
  fish: SceneFish,
  time: number,
  width: number,
  height: number,
): void {
  const species = fishing.fishSpeciesById(fish.species);
  if (!species) return;
  const length = drawnLength(fish.length) * scale;
  if (sx < -length || sx > width + length || sy < -length || sy > height + length) return;
  const facing = fish.vx >= 0 ? 1 : -1;
  const fast = fish.mode === 'hooked' || fish.mode === 'flee';
  const wiggle = Math.sin(time / (fast ? 55 : 170) + fish.id * 1.7) * (fast ? 0.3 : 0.16);
  const base = hex(species.color);
  ctx.save();
  ctx.globalAlpha = fish.alpha;
  ctx.translate(sx, sy);
  ctx.scale(facing, 1);
  if (species.shape === 'octopus') {
    // タコ：丸い頭と、ゆれる8本の足。
    ctx.strokeStyle = css(base);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, length * 0.07);
    for (let leg = 0; leg < 8; leg++) {
      const lx = -length * 0.2 + (leg / 7) * length * 0.4;
      ctx.beginPath();
      ctx.moveTo(lx, length * 0.05);
      ctx.quadraticCurveTo(
        lx + Math.sin(time / 200 + leg) * length * 0.12,
        length * 0.25,
        lx + Math.sin(time / 260 + leg * 1.3) * length * 0.18,
        length * 0.42,
      );
      ctx.stroke();
    }
    ctx.fillStyle = css(base);
    ctx.beginPath();
    ctx.ellipse(0, -length * 0.1, length * 0.26, length * 0.22, wiggle * 0.3, 0, Math.PI * 2);
    ctx.fill();
    drawEye(ctx, length * 0.1, -length * 0.08, length);
    ctx.restore();
    return;
  }
  const tall = species.shape === 'flat' ? 0.13 : 0.2;
  // しっぽと背びれ。
  ctx.fillStyle = css(mix(base, [40, 40, 60], 0.25));
  ctx.beginPath();
  ctx.moveTo(-length * 0.4, 0);
  ctx.lineTo(-length * 0.66, -length * (tall + wiggle * 0.3));
  ctx.lineTo(-length * 0.66, length * (tall - wiggle * 0.3));
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-length * 0.15, -length * tall * 0.8);
  ctx.quadraticCurveTo(0, -length * tall * 1.6, length * 0.12, -length * tall * 0.85);
  ctx.fill();
  // からだ（おなかは明るい）。
  const body = ctx.createLinearGradient(0, -length * tall, 0, length * tall);
  body.addColorStop(0, css(mix(base, [20, 30, 50], 0.25)));
  body.addColorStop(1, css(mix(base, [255, 255, 255], 0.5)));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, length * 0.45, length * tall, wiggle * 0.15, 0, Math.PI * 2);
  ctx.fill();
  drawEye(ctx, length * 0.28, -length * tall * 0.25, length);
  ctx.restore();
}

/** 釣れた魚の絵（カードの上）。魚の大きさにかかわらず、枠いっぱいに描く。 */
export function drawPortrait(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  species: string,
  length: number,
  time: number,
): void {
  ctx.clearRect(0, 0, width, height);
  const scale = (width * 0.6) / drawnLength(length);
  const fish: SceneFish = { id: 0, species, x: 0, y: 0, vx: 1, length, mode: 'roam', alpha: 1 };
  drawFish(ctx, width * 0.56, height / 2, scale, fish, time, width, height);
}

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, length: number): void {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.6, length * 0.05), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1b24';
  ctx.beginPath();
  ctx.arc(x + length * 0.01, y, Math.max(1, length * 0.028), 0, Math.PI * 2);
  ctx.fill();
}
