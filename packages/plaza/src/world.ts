import { type GameEntry, type GameId, gameTable, type PortalId } from './games/index.js';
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
  game: GameId | null;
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

function portal(id: PortalId, game: GameId | null, x: number, z: number, size = 1.7): PortalSpec {
  return { id, game, ...footprint(x, z, size) };
}

/** ゲームの表から入口を作る（`soon` の入口は、まだ遊べない「準備中」）。 */
export function portalsOf(table: readonly GameEntry[]): PortalSpec[] {
  return table.map((entry) =>
    portal(
      entry.id as PortalId,
      entry.soon ? null : (entry.id as GameId),
      entry.portal.x,
      entry.portal.z,
      entry.portal.size,
    ),
  );
}

/** 広場のまわりの入口（ゲームの表 games/index.ts から作る、#32）。 */
export const portals: PortalSpec[] = portalsOf(gameTable);

/** 広場のまわりの建物（#25）。ゲームの入口とは別で、中へは移らず、前に立つと画面が開く。 */
export const buildingIds = ['store', 'aquarium'] as const;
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
  rotation: number;
}

/** 広場のふちのベンチ。入口へ向かう道とかぶらない角度に置く。 */
export const benches: BenchSpec[] = [60, 120, 195, 345].map((degrees) => {
  const angle = (degrees / 180) * Math.PI;
  const x = Math.cos(angle) * 9.4;
  const z = Math.sin(angle) * 9.4;
  return { x, z, rotation: facingCenter(x, z) };
});

/** 広場のふちの街灯。 */
export const lamps: Vec2[] = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2 + Math.PI / 8;
  return { x: Math.cos(angle) * (PLAZA_RADIUS + 0.7), z: Math.sin(angle) * (PLAZA_RADIUS + 0.7) };
});

/** ぶつかるもの（噴水・入口・ベンチ・街灯・近くの木）。 */
export const obstacles: Circle[] = [
  { x: 0, z: 0, r: FOUNTAIN_RADIUS },
  ...destinations.map((spec) => spec.body),
  ...benches.map((bench) => ({ x: bench.x, z: bench.z, r: 0.95 })),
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
      const dx = px - obstacle.x;
      const dz = pz - obstacle.z;
      const distance = Math.hypot(dx, dz);
      const minimum = obstacle.r + AVATAR_RADIUS;
      if (distance >= minimum) continue;
      moved = true;
      if (distance < 1e-6) {
        px = obstacle.x + minimum;
        continue;
      }
      px = obstacle.x + (dx / distance) * minimum;
      pz = obstacle.z + (dz / distance) * minimum;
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
function aroundObstacles(a: Vec2, b: Vec2, depth = 0): Vec2[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length2 = dx * dx + dz * dz;
  if (length2 < 1e-6 || depth > 3) return [b];
  for (const obstacle of obstacles.slice(1)) {
    const t = Math.min(
      1,
      Math.max(0, ((obstacle.x - a.x) * dx + (obstacle.z - a.z) * dz) / length2),
    );
    const px = a.x + dx * t - obstacle.x;
    const pz = a.z + dz * t - obstacle.z;
    const gap = Math.hypot(px, pz);
    const minimum = obstacle.r + AVATAR_RADIUS;
    if (gap >= minimum || t <= 0 || t >= 1) continue;
    // 線がかすめる側へよける（真ん中を通るなら、進む向きの右へ）。
    const length = Math.sqrt(length2);
    const [nx, nz] = gap > 1e-3 ? [px / gap, pz / gap] : [dz / length, -dx / length];
    const aside = { x: obstacle.x + nx * (minimum + 0.45), z: obstacle.z + nz * (minimum + 0.45) };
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
  return spec ? routeTo(from, spec) : [];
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
