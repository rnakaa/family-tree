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

/** 入口に置くゲーム。`soon-*` はまだ遊べない「準備中」の入口。 */
export const portalIds = [
  'checkers',
  'chess',
  'trolley',
  'soon-garden',
  'soon-lighthouse',
] as const;
export type PortalId = (typeof portalIds)[number];
export type GameId = 'checkers' | 'chess' | 'trolley';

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

function portal(id: PortalId, game: GameId | null, x: number, z: number, size = 1.7): PortalSpec {
  const distance = Math.hypot(x, z);
  const ux = x / distance;
  const uz = z / distance;
  return {
    id,
    game,
    x,
    z,
    rotation: facingCenter(x, z),
    // 入口の少し手前（広場の側）に立つと反応する。
    trigger: { x: x - ux * (size + 1.1), z: z - uz * (size + 1.1), r: 1.5 },
    // 建物は入口の位置より少し奥にある。
    body: { x: x + ux * 0.6, z: z + uz * 0.6, r: size },
  };
}

/** 北（奥）にトロッコ、その左右にチェスとチェッカー、東西に準備中の入口。 */
export const portals: PortalSpec[] = [
  portal('trolley', 'trolley', 0, -27, 2.2),
  portal('chess', 'chess', -19.5, -18),
  portal('checkers', 'checkers', 19.5, -18),
  portal('soon-garden', null, -26, 6),
  portal('soon-lighthouse', null, 26, 6),
];

/** 決まった種から同じ乱数を出す（サーバーと画面で木の位置をそろえる）。 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 広場から各入口へ続く小道の向き。木や花はこの上に置かない。 */
export function pathAngles(): number[] {
  return portals.map((spec) => Math.atan2(spec.z, spec.x));
}

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/** その地点が小道の上か（花や木を避けるのに使う）。 */
export function onPath(x: number, z: number, halfWidth = 1.6): boolean {
  const r = Math.hypot(x, z);
  if (r < PLAZA_RADIUS) return false;
  for (const spec of portals) {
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
    if (portals.some((spec) => Math.hypot(spec.x - x, spec.z - z) < 7)) continue;
    if (list.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 4.2)) continue;
    list.push({ x, z, scale: 0.8 + random() * 0.7, kind: Math.floor(random() * 3) });
  }
  return list;
})();

export interface BenchSpec extends Vec2 {
  rotation: number;
}

/** 広場のふちのベンチ。小道とかぶらない角度に置く。 */
export const benches: BenchSpec[] = [0.25, 0.75, 1.25, 1.75].map((turn) => {
  const angle = turn * Math.PI + Math.PI / 4;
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
  ...portals.map((spec) => spec.body),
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
