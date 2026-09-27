import { fishing } from '@family-tree/plaza';
import { css, drawnLength, hex, mix, paintCreature } from './creatures';

export { drawnLength };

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

/** 釣る人（#36 で、いっしょに釣る人も描く）。 */
export interface SceneAngler {
  id: string;
  /** 服の色（アバターの色）と、名前（ほかの人のエサに添える）。 */
  color: string;
  name: string;
  self: boolean;
  /** エサ（投げる前は null）。 */
  bait: { x: number; y: number } | null;
  phase: fishing.FishingPhase;
  /** ひっぱり合いの進み具合（0〜1）。 */
  progress: number;
  /** 魚が急に走って、強く引いている。 */
  running: boolean;
}

export interface Scene {
  /** 釣る人（自分がいちばん前）。 */
  anglers: SceneAngler[];
  fish: SceneFish[];
  /** 力をためているとき：落ちる場所（m）。 */
  aim: number | null;
  /** エサが水に落ちたところ（ms は落ちてからの時間）。 */
  splash: { x: number; ms: number } | null;
  /** ボートで沖にいるとき（#36）。 */
  boat: { x: number } | null;
}

export interface Camera {
  x: number;
  y: number;
  /** 1m の画面の大きさ（px）。 */
  scale: number;
}

type Rgb = [number, number, number];

/** 深さごとの水の色（浅いと明るい青、深いと暗い紺）。 */
const waterStops: [number, Rgb][] = [
  [0, hex('#7fcde6')],
  [3, hex('#3c95c4')],
  [8, hex('#175a8a')],
  [16, hex('#06233f')],
  [45, hex('#020a17')],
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

/** 釣り人の座る場所と竿の先。岸では桟橋に並び、ボートではボートに並んで座る（#36）。 */
export function seatOf(
  index: number,
  boat: { x: number } | null,
): { hip: { x: number; y: number }; tip: { x: number; y: number } } {
  if (boat) {
    const x = boat.x - 1.9 + index * 1.25;
    return { hip: { x, y: -0.4 }, tip: { x: x + 1.05, y: -1.7 } };
  }
  const x = -0.75 - index * 1.3;
  return { hip: { x, y: -1.05 }, tip: { x: x + 1.1, y: -2.35 } };
}

/** カメラの行き先：投げる前は岸と投げられる範囲（ボートならボートのまわり）、投げたあとはエサを真ん中に。 */
export function cameraFor(scene: Scene, width: number, height: number, reach: number): Camera {
  const bait = scene.anglers[0]?.bait ?? null;
  if (!bait && scene.boat) {
    const scale = Math.max(14, Math.min(width / 18, height / 7));
    return { x: scene.boat.x, y: (height * 0.1) / scale, scale };
  }
  if (!bait) {
    // 投げる前：桟橋から、とどく所までを横いっぱいに（横長の画面では、奥の灯台も入れる）。
    // 水面は上から4割あたりに置く（空ばかりにならないように）。
    const left = width > height ? 4.5 : 2.2;
    const scale = Math.max(14, Math.min(width / (reach + left + 1), height / 7));
    return { x: (reach - left + 1) / 2, y: (height * 0.1) / scale, scale };
  }
  const scale = Math.max(26, Math.min(width, height) / 8.5);
  // 水面の近くでも、空が画面の3分の1を超えないようにする。
  return { x: bait.x, y: Math.max(bait.y, height / 6 / scale), scale };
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

  // 桟橋（またはボート）と釣り人。
  if (scene.boat) drawBoat(ctx, toX, toY, scale, scene.boat, time);
  else if (toX(0) > -1) drawPier(ctx, toX, toY, scale);
  for (const [index, angler] of scene.anglers.entries()) {
    drawAngler(ctx, toX, toY, scale, angler, seatOf(index, scene.boat), time);
  }

  // 落ちる場所のしるし（力をためているとき）。
  const own = seatOf(0, scene.boat).tip;
  if (scene.aim !== null) {
    const ax = toX(scene.aim);
    const tipX = toX(own.x);
    const tipY = toY(own.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    const arc = scene.boat ? 1 : 0.8 + scene.aim * 0.2;
    ctx.quadraticCurveTo((tipX + ax) / 2, tipY - arc * scale, ax, surfaceY);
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

  // 釣り糸とエサ（ほかの人のぶんも。自分のは、いちばん上に描く）。
  for (let index = scene.anglers.length - 1; index >= 0; index--) {
    const angler = scene.anglers[index]!;
    if (!angler.bait) continue;
    drawLine(ctx, toX, toY, scale, angler, angler.bait, seatOf(index, scene.boat).tip, time);
  }

  // 魚。
  for (const fish of scene.fish) {
    drawFish(ctx, toX(fish.x), toY(fish.y), scale, fish, time, width, height);
  }

  // 深い所では、エサのまわりだけが明るい（エサの目線）。
  const dark = Math.min(0.6, Math.max(0, (camera.y - 2.5) / 12));
  const focus = scene.anglers[0]?.bait;
  if (dark > 0.01 && focus) {
    const cx = toX(focus.x);
    const cy = toY(focus.y);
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
}

/** 沖に浮かぶボート（波でゆれる）。 */
function drawBoat(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  boat: { x: number },
  time: number,
): void {
  const bob = Math.sin(time / 800) * 0.05;
  const left = toX(boat.x - 2.9);
  const right = toX(boat.x + 2.9);
  const top = toY(-0.3 + bob);
  const bottom = toY(0.45 + bob);
  ctx.fillStyle = '#b5673b';
  ctx.beginPath();
  ctx.moveTo(left - 0.25 * scale, top);
  ctx.lineTo(right + 0.35 * scale, top - 0.1 * scale);
  ctx.quadraticCurveTo(right, bottom, toX(boat.x + 1.8), bottom);
  ctx.lineTo(toX(boat.x - 2.2), bottom);
  ctx.quadraticCurveTo(left, bottom, left - 0.25 * scale, top);
  ctx.closePath();
  ctx.fill();
  // ふちと、白い線。
  ctx.fillStyle = '#7a3f22';
  ctx.fillRect(left - 0.2 * scale, top - 0.08 * scale, right - left + 0.5 * scale, 0.12 * scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(left, top + 0.22 * scale, right - left, 0.06 * scale);
  // うしろのエンジン。
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(left - 0.55 * scale, top - 0.35 * scale, 0.35 * scale, 0.9 * scale);
}

/** 釣り人（座って竿を持つ）。ひっぱり合いでは、竿がしなる。 */
function drawAngler(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  angler: SceneAngler,
  seat: { hip: { x: number; y: number }; tip: { x: number; y: number } },
  time: number,
): void {
  const { hip, tip } = seat;
  const bob = Math.sin(time / 700 + hip.x) * 0.02;
  ctx.fillStyle = '#3a3f55';
  ctx.beginPath();
  ctx.roundRect(toX(hip.x - 0.1), toY(hip.y - 0.1), 0.75 * scale, 0.18 * scale, 0.08 * scale);
  ctx.fill();
  ctx.fillRect(toX(hip.x + 0.52), toY(hip.y - 0.1), 0.16 * scale, 0.6 * scale);
  ctx.fillStyle = angler.color;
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
  // 竿。
  const bend =
    angler.phase === 'fight' ? (angler.running ? 0.6 : 0.35) + Math.sin(time / 90) * 0.06 : 0;
  ctx.strokeStyle = '#3b2a1a';
  ctx.lineWidth = Math.max(2, 0.06 * scale);
  ctx.beginPath();
  ctx.moveTo(toX(hip.x + 0.2), toY(hip.y - 0.55 + bob));
  ctx.quadraticCurveTo(
    toX((hip.x + tip.x) / 2 + bend * 0.3),
    toY((hip.y + tip.y) / 2 - 0.4 + bend * 0.2),
    toX(tip.x),
    toY(tip.y + bend),
  );
  ctx.stroke();
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  toX: (x: number) => number,
  toY: (y: number) => number,
  scale: number,
  angler: SceneAngler,
  bait: { x: number; y: number },
  tip: { x: number; y: number },
  time: number,
): void {
  const shake =
    angler.phase === 'bite'
      ? Math.sin(time / 28) * 0.08
      : angler.phase === 'nibble'
        ? Math.sin(time / 60) * 0.035
        : 0;
  const bx = toX(bait.x + shake);
  const by = toY(bait.y);
  const tight = angler.phase === 'fight';
  const tipX = toX(tip.x);
  const tipY = toY(tip.y + (tight ? 0.35 : 0));
  const surfaceY = toY(0);
  // 水面までは、たるんだ糸。水の中では、まっすぐエサへ。ひっぱり合いでは張って、あぶないと赤くなる。
  const danger = tight ? Math.max(angler.running ? 0.9 : 0, 1 - angler.progress * 2) : 0;
  const alpha = angler.self ? 0.9 : 0.6;
  ctx.strokeStyle = tight
    ? css(mix([245, 245, 245], [255, 90, 90], danger), alpha)
    : `rgba(245, 245, 245, ${alpha})`;
  ctx.lineWidth = tight ? 1.6 : 1.1;
  const underwater = bait.y > 0.05;
  const entryX = underwater ? toX(tip.x + (bait.x - tip.x) * 0.92 + shake) : bx;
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
  // 浮き（水面）。つつかれるとゆれ、食いつかれると沈む。ほかの人の浮きは、その人の色で、名前を添える。
  if (underwater) {
    const dip =
      angler.phase === 'bite'
        ? 0.18
        : angler.phase === 'nibble'
          ? Math.abs(Math.sin(time / 120)) * 0.08
          : 0;
    const fy = surfaceY + dip * scale - 0.05 * scale;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(entryX, fy, 0.1 * scale, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = angler.self ? '#e5484d' : angler.color;
    ctx.beginPath();
    ctx.arc(entryX, fy, 0.1 * scale, 0, Math.PI);
    ctx.fill();
    if (!angler.self) {
      ctx.font = `600 ${Math.max(11, Math.round(0.28 * scale))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      const label = angler.name;
      const width = ctx.measureText(label).width + 12;
      const ly = fy - 0.45 * scale;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.roundRect(entryX - width / 2, ly - 11, width, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#2b2233';
      ctx.fillText(label, entryX, ly + 3);
    }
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
  if (angler.phase === 'sinking') {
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
  if (angler.phase === 'bite' && angler.self) {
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
  ctx.save();
  ctx.globalAlpha = fish.alpha;
  ctx.translate(sx, sy);
  ctx.scale(facing, 1);
  paintCreature(ctx, species.look, length, time, {
    fast: fish.mode === 'hooked' || fish.mode === 'flee',
    seed: fish.id,
  });
  ctx.restore();
}

/** 絵を枠に合わせる大きさ（枠のはば・高さに対する割合）と、ずらす量（描く長さに対する割合）。 */
const portraitFit: Partial<
  Record<fishing.FishShape, { width: number; height: number; x?: number; y?: number }>
> = {
  seahorse: { width: 1, height: 0.85, x: 0.5 },
  octopus: { width: 0.5, height: 1.2, x: 0.5, y: -0.05 },
  sunfish: { width: 0.62, height: 0.75, x: 0.5 },
  angler: { width: 0.55, height: 1, y: 0.06 },
  boot: { width: 0.62, height: 1.2, x: 0.5, y: 0.12 },
  chest: { width: 0.55, height: 1.4, x: 0.5, y: 0.02 },
};

/**
 * 釣れた魚・図鑑の絵。魚の大きさにかかわらず、枠いっぱいに描く。
 * shadow を渡すと、その色の影だけにする（図鑑で、まだ釣っていない魚）。
 */
export function drawPortrait(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  species: string,
  time: number,
  shadow?: string,
): void {
  ctx.clearRect(0, 0, width, height);
  const entry = fishing.fishSpeciesById(species);
  if (!entry) return;
  // 横長の魚は横はばで、縦に長いもの（タコ・マンボウ・長靴など）は高さで合わせる。
  const fit = portraitFit[entry.look.shape] ?? { width: 0.62, height: 1.6 };
  const size = Math.min(width * fit.width, height * fit.height);
  ctx.save();
  ctx.translate(width * (fit.x ?? 0.53), height / 2 + size * (fit.y ?? 0));
  paintCreature(ctx, entry.look, size, time, { seed: 3 });
  ctx.restore();
  if (shadow) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
