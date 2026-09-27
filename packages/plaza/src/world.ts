import {
  type GameEntry,
  type GameId,
  gameTable,
  type PlaceId,
  type PortalId,
} from './games/index.js';
import { seededRandom } from './random.js';

/**
 * ひろばの地形。サーバー（位置の確かめ）と画面（描画と自分の移動）が同じ値を使うので、
 * ここを変えれば両方が一緒に変わる。単位はおおよそメートル。アバターの背丈は 1.3 ほど。
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface Circle extends Vec2 {
  r: number;
}

/**
 * ぶつかる物。ふつうは円。ベンチのような細長い物は、芯が線分のカプセル
 * （ax, az は、真ん中から片方の端までの向きと長さ）。
 */
export interface Obstacle extends Circle {
  ax?: number;
  az?: number;
}

/** 真ん中の石畳の広場。 */
export const PLAZA_RADIUS = 12;
/** ここまでは平ら。外へ行くと、なだらかな丘になる。 */
export const FLAT_RADIUS = 33;
/** 歩ける範囲。これより外はお花畑の眺めだけ。 */
export const WALK_RADIUS = 38;
/** 噴水の池のふち。 */
export const FOUNTAIN_RADIUS = 3.1;
/** アバターの体の太さ（ぶつかる判定）。 */
export const AVATAR_RADIUS = 0.35;

export const WALK_SPEED = 3.2;
export const RUN_SPEED = 5.6;

/** 位置を配る間隔。画面はこの少し後ろを補間して、なめらかに見せる。 */
export const TICK_MS = 100;
export const INTERPOLATION_DELAY_MS = 140;

export const PLAZA_WS_PATH = '/api/v1/plaza/ws';

export interface PortalSpec extends Vec2 {
  id: PortalId;
  /** 遊べるゲーム（準備中の入口と、入ると移る場所は null）。 */
  game: GameId | null;
  /** 入ると移る場所（みんなの花壇、#45）。ゲームの入口は null。 */
  place: PlaceId | null;
  /** 入口の正面が広場の真ん中を向く角度（Y軸まわり）。 */
  rotation: number;
  /** この円の中に立つと「入りますか？」を出す。 */
  trigger: Circle;
  /** 入口の建物そのもの。ここへは入れない。 */
  body: Circle;
}

function facingCenter(x: number, z: number): number {
  return Math.atan2(-x, -z);
}

/** 広場の中に置く物（掲示板など）：真ん中を向き、すぐ前に立つと反応する。 */
function nearFountain(
  degrees: number,
  radius: number,
  size: number,
): Vec2 & { rotation: number; trigger: Circle; body: Circle } {
  const angle = (degrees / 180) * Math.PI;
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  const x = ux * radius;
  const z = uz * radius;
  return {
    x,
    z,
    rotation: facingCenter(x, z),
    trigger: { x: x - ux * (size + 0.9), z: z - uz * (size + 0.9), r: 1.1 },
    body: { x, z, r: size },
  };
}

/** 入口や建物の置き方：正面が広場の真ん中を向き、手前に立つと反応して、奥に建物がある。 */
function footprint(
  x: number,
  z: number,
  size: number,
): Vec2 & { rotation: number; trigger: Circle; body: Circle } {
  const distance = Math.hypot(x, z);
  const ux = x / distance;
  const uz = z / distance;
  return {
    x,
    z,
    rotation: facingCenter(x, z),
    // 入口の少し手前（広場の側）に立つと反応する。
    trigger: { x: x - ux * (size + 1.1), z: z - uz * (size + 1.1), r: 1.5 },
    // 建物は入口の位置より少し奥にある。
    body: { x: x + ux * 0.6, z: z + uz * 0.6, r: size },
  };
}

function portal(
  id: PortalId,
  game: GameId | null,
  place: PlaceId | null,
  x: number,
  z: number,
  size = 1.7,
): PortalSpec {
  return { id, game, place, ...footprint(x, z, size) };
}

/**
 * ゲームの表から入口を作る（`soon` の入口は、まだ遊べない「準備中」。`place` の入口は、
 * 入ると、ゲームの部屋ではなく、その場所の画面へ移る）。
 */
export function portalsOf(table: readonly GameEntry[]): PortalSpec[] {
  return table.map((entry) =>
    portal(
      entry.id as PortalId,
      entry.soon || entry.place ? null : (entry.id as GameId),
      entry.place ?? null,
      entry.portal.x,
      entry.portal.z,
      entry.portal.size,
    ),
  );
}

/** 広場のまわりの入口（ゲームの表 games/index.ts から作る、#32）。 */
export const portals: PortalSpec[] = portalsOf(gameTable);

/** 広場のまわりの建物（#25）。ゲームの入口とは別で、中へは移らず、前に立つと画面が開く。 */
export const buildingIds = ['store', 'aquarium', 'board'] as const;
export type BuildingId = (typeof buildingIds)[number];

export interface BuildingSpec extends Vec2 {
  id: BuildingId;
  rotation: number;
  /** この円の中に立つと「入りますか？」を出す。 */
  trigger: Circle;
  /** 建物そのもの。ここへは入れない。 */
  body: Circle;
}

/**
 * お店は、北のトロッコと北東のチェッカーのあいだ（入ってきたときに見える側）。
 * みんなの水槽（#37）は、東の釣り場の近く（南東）。
 */
export const buildings: BuildingSpec[] = [
  { id: 'store', ...footprint(9.8, -21.9, 1.8) },
  { id: 'aquarium', ...footprint(21, 17, 2.4) },
  // 噴水の近くの掲示板（#42）。広場の中なので、前に立つ所は掲示板のすぐ前にする。
  { id: 'board', ...nearFountain(150, 8.2, 0.75) },
];

/** 広場から続く小道の行き先（入口と建物）。 */
const destinations: (Vec2 & { trigger: Circle; body: Circle })[] = [...portals, ...buildings];

/** 広場から各入口・建物へ続く小道の向き。木や花はこの上に置かない。 */
export function pathAngles(): number[] {
  return destinations.map((spec) => Math.atan2(spec.z, spec.x));
}

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/** その地点が小道の上か（花や木を避けるのに使う）。 */
export function onPath(x: number, z: number, halfWidth = 1.6): boolean {
  const r = Math.hypot(x, z);
  if (r < PLAZA_RADIUS) return false;
  for (const spec of destinations) {
    const length = Math.hypot(spec.x, spec.z);
    if (r > length + 1) continue;
    // 小道の線分への距離。
    const ux = spec.x / length;
    const uz = spec.z / length;
    const along = x * ux + z * uz;
    const px = x - ux * along;
    const pz = z - uz * along;
    if (Math.hypot(px, pz) < halfWidth + (along / length) * 0.8) return true;
  }
  return false;
}

export interface TreeSpec extends Vec2 {
  scale: number;
  kind: number;
}

/** 広場を遠巻きに囲む木。歩ける範囲に近いものは、ぶつかる判定にも使う。 */
export const trees: TreeSpec[] = (() => {
  const random = seededRandom(20240501);
  const list: TreeSpec[] = [];
  const paths = pathAngles();
  let attempts = 0;
  while (list.length < 46 && attempts < 2000) {
    attempts++;
    const angle = random() * Math.PI * 2;
    const r = 31 + random() ** 0.8 * 44;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (paths.some((path) => angleGap(path, angle) < 0.22 && r < 40)) continue;
    if (destinations.some((spec) => Math.hypot(spec.x - x, spec.z - z) < 7)) continue;
    if (list.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 4.2)) continue;
    list.push({ x, z, scale: 0.8 + random() * 0.7, kind: Math.floor(random() * 3) });
  }
  return list;
})();

export interface BenchSpec extends Vec2 {
  /** 座った人が向く向き（広場の真ん中）。 */
  rotation: number;
}

/** 広場のふちのベンチ。入口へ向かう道とかぶらない角度に置く。 */
export const benches: BenchSpec[] = [60, 120, 195, 345].map((degrees) => {
  const angle = (degrees / 180) * Math.PI;
  const x = Math.cos(angle) * 9.4;
  const z = Math.sin(angle) * 9.4;
  return { x, z, rotation: facingCenter(x, z) };
});

/** ベンチ1つの席の数（#39）。 */
export const SEATS_PER_BENCH = 2;
/** ベンチのぶつかる形：横長のカプセル（芯の半分の長さと、太さ）。 */
const BENCH_HALF = 0.45;
const BENCH_RADIUS = 0.42;
/** 席の、ベンチの真ん中からの横の位置。 */
const SEAT_SIDE = 0.42;
/** 座った人の体の位置（ベンチの芯から前へ。背もたれに背中がつく）。 */
const SEAT_FORWARD = 0.1;
/** 座りに来た人・立ち上がった人が立つ位置（ベンチの芯から前へ。ベンチにはめり込まない）。 */
const STAND_FORWARD = BENCH_RADIUS + AVATAR_RADIUS + 0.03;
/** 席から、これだけの近さにいれば座れる（サーバーが確かめる）。 */
export const SEAT_REACH = 1.6;

/** ベンチの席（何番目のベンチの、何番目の席か）。 */
export interface SeatRef {
  bench: number;
  seat: number;
}

/** ベンチの前の向き（広場の真ん中へ）と、横の向き。 */
function benchAxes(bench: BenchSpec): { front: Vec2; side: Vec2 } {
  return {
    front: { x: Math.sin(bench.rotation), z: Math.cos(bench.rotation) },
    side: { x: Math.cos(bench.rotation), z: -Math.sin(bench.rotation) },
  };
}

/** ベンチの真ん中から、横へ side、前へ forward の位置。 */
function onBench(ref: SeatRef, forward: number): (Vec2 & { rotation: number }) | null {
  const bench = benches[ref.bench];
  if (!bench || !Number.isInteger(ref.seat) || ref.seat < 0 || ref.seat >= SEATS_PER_BENCH) {
    return null;
  }
  const { front, side } = benchAxes(bench);
  const across = ref.seat === 0 ? -SEAT_SIDE : SEAT_SIDE;
  return {
    x: bench.x + front.x * forward + side.x * across,
    z: bench.z + front.z * forward + side.z * across,
    rotation: bench.rotation,
  };
}

/** 席に座った人の位置と向き。 */
export function seatSpot(ref: SeatRef): (Vec2 & { rotation: number }) | null {
  return onBench(ref, SEAT_FORWARD);
}

/** 席の前の、立つ位置（座りに来るとき・立ち上がったとき）。 */
export function standSpot(ref: SeatRef): (Vec2 & { rotation: number }) | null {
  return onBench(ref, STAND_FORWARD);
}

/** 全部の席。 */
export const seats: SeatRef[] = benches.flatMap((_, bench) =>
  Array.from({ length: SEATS_PER_BENCH }, (_, seat) => ({ bench, seat })),
);

export function sameSeat(a: SeatRef | null | undefined, b: SeatRef | null | undefined): boolean {
  return !!a && !!b && a.bench === b.bench && a.seat === b.seat;
}

/**
 * いちばん近い空いている席（立つ位置までの近さで比べる）。
 * bench を渡せば、そのベンチの席だけ。within より遠ければ無し。
 */
export function nearestSeat(
  from: Vec2,
  free: (ref: SeatRef) => boolean,
  options: { bench?: number; within?: number } = {},
): SeatRef | null {
  let best: SeatRef | null = null;
  let bestDistance = options.within ?? Number.POSITIVE_INFINITY;
  for (const ref of seats) {
    if (options.bench !== undefined && ref.bench !== options.bench) continue;
    const spot = standSpot(ref)!;
    const distance = Math.hypot(spot.x - from.x, spot.z - from.z);
    if (distance < bestDistance && free(ref)) {
      best = ref;
      bestDistance = distance;
    }
  }
  return best;
}

/** 広場のふちの街灯。 */
export const lamps: Vec2[] = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2 + Math.PI / 8;
  return { x: Math.cos(angle) * (PLAZA_RADIUS + 0.7), z: Math.sin(angle) * (PLAZA_RADIUS + 0.7) };
});

/** ぶつかるもの（噴水・入口・ベンチ・街灯・近くの木）。 */
export const obstacles: Obstacle[] = [
  { x: 0, z: 0, r: FOUNTAIN_RADIUS },
  ...destinations.map((spec) => spec.body),
  ...benches.map((bench) => {
    const { side } = benchAxes(bench);
    return {
      x: bench.x,
      z: bench.z,
      r: BENCH_RADIUS,
      ax: side.x * BENCH_HALF,
      az: side.z * BENCH_HALF,
    };
  }),
  ...lamps.map((lamp) => ({ ...lamp, r: 0.28 })),
  ...trees
    .filter((tree) => Math.hypot(tree.x, tree.z) < WALK_RADIUS + 3)
    .map((tree) => ({ x: tree.x, z: tree.z, r: 0.55 * tree.scale })),
];

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 地面の高さ。広場のまわりは平らで、遠くへ行くほど丘がうねる。 */
export function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= FLAT_RADIUS) return 0;
  const rise = smoothstep(FLAT_RADIUS, 110, r);
  const waves =
    Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.052 - 0.4) * 3.2 +
    Math.sin((x + z) * 0.021) * 2.4 +
    Math.cos(x * 0.11 - z * 0.07) * 0.6;
  return rise * (7 + waves) + smoothstep(FLAT_RADIUS, 60, r) * 0.6;
}

/** 物の芯（円なら真ん中、カプセルなら線分）のうち、点にいちばん近い所。 */
function nearestCore(obstacle: Obstacle, x: number, z: number): Vec2 {
  const ax = obstacle.ax ?? 0;
  const az = obstacle.az ?? 0;
  const length2 = ax * ax + az * az;
  if (length2 === 0) return obstacle;
  const t = Math.max(-1, Math.min(1, ((x - obstacle.x) * ax + (z - obstacle.z) * az) / length2));
  return { x: obstacle.x + ax * t, z: obstacle.z + az * t };
}

/** 点から物のふちまでの距離（めり込んでいればマイナス）。 */
export function obstacleGap(obstacle: Obstacle, point: Vec2): number {
  const core = nearestCore(obstacle, point.x, point.z);
  return Math.hypot(point.x - core.x, point.z - core.z) - obstacle.r;
}

/**
 * 行きたい位置を、歩ける位置に直す。歩ける範囲の外へは出さず、
 * 物にめり込んだら外へ押し出す（押し出された方向へ滑るので、角で引っかからない）。
 */
export function resolvePosition(x: number, z: number): Vec2 {
  let px = Number.isFinite(x) ? x : 0;
  let pz = Number.isFinite(z) ? z : 0;
  for (let pass = 0; pass < 3; pass++) {
    const r = Math.hypot(px, pz);
    if (r > WALK_RADIUS) {
      px = (px / r) * WALK_RADIUS;
      pz = (pz / r) * WALK_RADIUS;
    }
    let moved = false;
    for (const obstacle of obstacles) {
      const core = nearestCore(obstacle, px, pz);
      const dx = px - core.x;
      const dz = pz - core.z;
      const distance = Math.hypot(dx, dz);
      const minimum = obstacle.r + AVATAR_RADIUS;
      if (distance >= minimum) continue;
      moved = true;
      if (distance < 1e-6) {
        px = core.x + minimum;
        continue;
      }
      px = core.x + (dx / distance) * minimum;
      pz = core.z + (dz / distance) * minimum;
    }
    if (!moved) break;
  }
  return { x: px, z: pz };
}

/** 入ってきた人が立つ場所。広場の手前側に、噴水を向いて立つ。 */
export function spawnPoint(random: () => number = Math.random): Vec2 & { rotation: number } {
  const angle = Math.PI / 2 + (random() - 0.5) * 1.6;
  const r = 5.5 + random() * 3;
  const spot = resolvePosition(Math.cos(angle) * r, Math.sin(angle) * r);
  return { ...spot, rotation: facingCenter(spot.x, spot.z) };
}

/** 入口の前に立つ場所（部屋から戻ってきたとき）。 */
export function portalExit(id: PortalId): (Vec2 & { rotation: number }) | null {
  const spec = portals.find((candidate) => candidate.id === id);
  if (!spec) return null;
  const length = Math.hypot(spec.x, spec.z);
  const back = 4.2;
  const spot = resolvePosition(
    spec.x - (spec.x / length) * (spec.body.r + back),
    spec.z - (spec.z / length) * (spec.body.r + back),
  );
  return { ...spot, rotation: facingCenter(spot.x, spot.z) };
}

/** 噴水から、これだけ離れて回り込む。 */
const FOUNTAIN_CLEARANCE = FOUNTAIN_RADIUS + AVATAR_RADIUS + 0.6;
/** 入口へ向かうときに、いったん立ち寄る場所（噴水と入口の間）の半径。 */
const ENTRY_RADIUS = 6.2;

/** from から to へまっすぐ歩くと噴水にぶつかるなら、噴水のまわりを回る点を返す。 */
function aroundFountain(from: Vec2, to: Vec2): Vec2[] {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length2 = dx * dx + dz * dz;
  const t = length2 > 0 ? Math.min(1, Math.max(0, -(from.x * dx + from.z * dz) / length2)) : 0;
  if (Math.hypot(from.x + dx * t, from.z + dz * t) >= FOUNTAIN_CLEARANCE) return [];
  const start = Math.atan2(from.z, from.x);
  let turn = Math.atan2(to.z, to.x) - start;
  turn = ((((turn + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  // 60度ずつ区切れば、区切りの間の弦も噴水に近づきすぎない。
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 3)));
  const radius = FOUNTAIN_CLEARANCE / Math.cos(Math.PI / 6) + 0.2;
  const points: Vec2[] = [];
  for (let i = 1; i <= steps; i++) {
    const angle = start + (turn * i) / steps;
    points.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
  }
  return points;
}

/** a から b へまっすぐ歩くと、ベンチや街灯などにぶつかるなら、その横を通る点を足す。 */
/**
 * a から (dx, dz) だけ進む道と、物の芯（円なら点、カプセルなら線分）が、いちばん近づく所。
 * t は道の上の位置（0〜1）、core は芯の上の点。
 */
function closestApproach(
  a: Vec2,
  dx: number,
  dz: number,
  obstacle: Obstacle,
): { t: number; core: Vec2 } {
  const ex = (obstacle.ax ?? 0) * 2;
  const ez = (obstacle.az ?? 0) * 2;
  const qx = obstacle.x - ex / 2;
  const qz = obstacle.z - ez / 2;
  const rx = a.x - qx;
  const rz = a.z - qz;
  const pathLength2 = dx * dx + dz * dz;
  const coreLength2 = ex * ex + ez * ez;
  const f = ex * rx + ez * rz;
  const c = dx * rx + dz * rz;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  let t = 0;
  let u = 0;
  if (coreLength2 < 1e-9) {
    t = clamp(-c / pathLength2);
  } else {
    const b = dx * ex + dz * ez;
    const denominator = pathLength2 * coreLength2 - b * b;
    t = denominator > 1e-9 ? clamp((b * f - c * coreLength2) / denominator) : 0;
    u = (b * t + f) / coreLength2;
    if (u < 0) {
      u = 0;
      t = clamp(-c / pathLength2);
    } else if (u > 1) {
      u = 1;
      t = clamp((b - c) / pathLength2);
    }
  }
  return { t, core: { x: qx + ex * u, z: qz + ez * u } };
}

function aroundObstacles(a: Vec2, b: Vec2, depth = 0): Vec2[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length2 = dx * dx + dz * dz;
  if (length2 < 1e-6 || depth > 3) return [b];
  for (const obstacle of obstacles.slice(1)) {
    const { t, core } = closestApproach(a, dx, dz, obstacle);
    const px = a.x + dx * t - core.x;
    const pz = a.z + dz * t - core.z;
    const gap = Math.hypot(px, pz);
    const minimum = obstacle.r + AVATAR_RADIUS;
    if (gap >= minimum || t <= 0 || t >= 1) continue;
    // 線がかすめる側へよける（真ん中を通るなら、進む向きの右へ）。
    const length = Math.sqrt(length2);
    const [nx, nz] = gap > 1e-3 ? [px / gap, pz / gap] : [dz / length, -dx / length];
    // よける点も、立てる所へ直しておく（ほかの物や、カプセルの別のところにめり込まないように）。
    const aside = resolvePosition(core.x + nx * (minimum + 0.45), core.z + nz * (minimum + 0.45));
    return [...aroundObstacles(a, aside, depth + 1), ...aroundObstacles(aside, b, depth + 1)];
  }
  return [b];
}

/**
 * 入口の前（立つ場所）までの道順。噴水をよけて、入口へ続く道に乗ってから進む。
 * 最後の点が入口の前。
 */
export function routeToPortal(from: Vec2, id: PortalId): Vec2[] {
  const spec = portals.find((candidate) => candidate.id === id);
  return spec ? routeTo(from, spec) : [];
}

/** 建物（お店など）の前までの道順。 */
export function routeToBuilding(from: Vec2, id: BuildingId): Vec2[] {
  const spec = buildings.find((candidate) => candidate.id === id);
  if (!spec) return [];
  // 広場の中の物（掲示板、#42）は、噴水とほかの物をよけて、すぐ前まで。
  if (Math.hypot(spec.x, spec.z) < PLAZA_RADIUS) {
    return routeInside(from, { x: spec.trigger.x, z: spec.trigger.z });
  }
  return routeTo(from, spec);
}

/** 噴水のふちの前（コインを投げる所、#43）までの道順。いまいる方から、まっすぐ近づく。 */
export function routeToFountain(from: Vec2): Vec2[] {
  const r = Math.hypot(from.x, from.z) || 1;
  const reach = FOUNTAIN_RADIUS + AVATAR_RADIUS + 0.9;
  const goal = resolvePosition((from.x / r) * reach, (from.z / r) * reach);
  return routeInside(from, goal);
}

/** 広場の中の行き先までの道順。噴水とほかの物をよける。 */
function routeInside(from: Vec2, goal: Vec2): Vec2[] {
  const route: Vec2[] = [];
  let previous = from;
  for (const point of [...aroundFountain(from, goal), goal]) {
    route.push(...aroundObstacles(previous, point));
    previous = point;
  }
  return route;
}

/** ベンチの席の前（立つ位置）までの道順（#39）。噴水とほかの物をよける。 */
export function routeToSeat(from: Vec2, ref: SeatRef): Vec2[] {
  const spot = standSpot(ref);
  return spot ? routeInside(from, { x: spot.x, z: spot.z }) : [];
}

function routeTo(from: Vec2, spec: Vec2 & { trigger: Circle }): Vec2[] {
  const length = Math.hypot(spec.x, spec.z);
  const ux = spec.x / length;
  const uz = spec.z / length;
  const along = from.x * ux + from.z * uz;
  const aside = Math.abs(from.x * uz - from.z * ux);
  const goal = { x: spec.trigger.x, z: spec.trigger.z };
  // もう道の上を入口へ向かっているなら、そのまま進む。
  if (along > ENTRY_RADIUS && aside < 1.5) return [goal];
  const entry = { x: ux * ENTRY_RADIUS, z: uz * ENTRY_RADIUS };
  const points: Vec2[] = [];
  let at = from;
  const r = Math.hypot(from.x, from.z);
  // 野原にいるなら、まず広場へ戻ってくる。
  if (r > ENTRY_RADIUS + 1) {
    at = { x: (from.x / r) * ENTRY_RADIUS, z: (from.z / r) * ENTRY_RADIUS };
    points.push(at);
  }
  points.push(...aroundFountain(at, entry), entry, goal);
  const route: Vec2[] = [];
  let previous = from;
  for (const point of points) {
    route.push(...aroundObstacles(previous, point));
    previous = point;
  }
  return route;
}
