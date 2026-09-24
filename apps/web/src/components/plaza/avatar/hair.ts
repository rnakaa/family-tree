import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 髪型（36種類）。いくつかの部品（頭にかぶさる殻・後ろ髪・毛束・おだんご・とんがり・アホ毛）を
 * 組み合わせて作る。座標は頭の中心が原点、頭の半径は 0.38。前が +z。
 */

type V3 = [number, number, number];

interface Cap {
  type: 'cap';
  /** 前・横・後ろで、てっぺんからどこまで覆うか（角度。1.57 で目の高さ）。 */
  front: number;
  side: number;
  back: number;
  radius?: number;
  /** 下へ行くほどふくらむ（ボブの丸み）。 */
  flare?: number;
  /** 前髪のぎざぎざ。 */
  zig?: [count: number, depth: number];
  /** 分け目。 */
  part?: 'center' | 'left' | 'right';
  /** 毛先のうねり。 */
  wave?: number;
  /** 前をふくらませる（リーゼント）。 */
  lift?: number;
  /** てっぺんを覆わない（横と後ろだけ）。 */
  start?: number;
}

interface Panel {
  type: 'panel';
  /** 後ろを0とした向きと幅（角度）。 */
  center: number;
  width: number;
  top: number;
  length: number;
  radius: number;
  spread?: number;
  wave?: number;
}

interface Ball {
  type: 'ball';
  at: V3;
  r: number;
  scale?: V3;
}

interface Chain {
  type: 'chain';
  points: [V3, V3, V3];
  r: [number, number];
  count: number;
  braid?: boolean;
}

interface Cone {
  type: 'cone';
  at: V3;
  dir: V3;
  r: number;
  length: number;
}

interface Tube {
  type: 'tube';
  points: V3[];
  r: number;
}

type Part = Cap | Panel | Ball | Chain | Cone | Tube;

const cap = (front: number, side: number, back: number, options: Partial<Cap> = {}): Cap => ({
  type: 'cap',
  front,
  side,
  back,
  ...options,
});

const longBack = (length = 0.85, width = 2.5, wave = 0): Panel => ({
  type: 'panel',
  center: 0,
  width,
  top: 0.02,
  length,
  radius: 0.405,
  spread: 0.06,
  wave,
});

function spikes(count: number, tilt: number, length: number, r = 0.08, ring = 0.55): Cone[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + 0.3;
    const dir: V3 = [
      Math.cos(angle) * Math.sin(ring),
      Math.cos(ring),
      Math.sin(angle) * Math.sin(ring) - 0.2,
    ];
    return {
      type: 'cone',
      at: [dir[0] * 0.33, dir[1] * 0.33 + 0.02, dir[2] * 0.33] as V3,
      dir: [dir[0] * (1 + tilt), dir[1], dir[2]] as V3,
      r,
      length,
    };
  });
}

function curls(count: number, radius: number, r: number, minY = -0.1): Ball[] {
  const out: Ball[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; out.length < count && i < count * 4; i++) {
    const y = 1 - (i / (count * 2)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * golden;
    const x = Math.cos(angle) * ring;
    const z = Math.sin(angle) * ring;
    // 顔の前は空けておく。
    if (y * radius < minY || (z > 0.45 && y < 0.55)) continue;
    out.push({ type: 'ball', at: [x * radius, y * radius, z * radius], r });
  }
  return out;
}

const braid = (from: V3, via: V3, to: V3, count = 9): Chain => ({
  type: 'chain',
  points: [from, via, to],
  r: [0.075, 0.05],
  count,
  braid: true,
});

/** 36種類の髪型。 */
export const hairStyles: Part[][] = [
  [cap(1.1, 1.62, 2.0, { zig: [7, 0.12] })],
  [cap(1.05, 1.6, 2.0, { part: 'left', lift: 0.03 })],
  [cap(1.0, 1.5, 1.9, { radius: 0.4 }), ...spikes(9, 0.4, 0.22, 0.085, 0.75)],
  [cap(1.3, 1.75, 1.95, { radius: 0.425, flare: 0.02 })],
  [cap(1.32, 2.15, 2.2, { radius: 0.42, flare: 0.03 })],
  [cap(1.2, 2.2, 2.25, { flare: 0.06, zig: [5, 0.06] })],
  [cap(1.15, 2.2, 2.3, { zig: [6, 0.08] }), longBack()],
  [
    cap(1.33, 2.0, 2.3),
    { type: 'panel', center: 1.32, width: 0.42, top: -0.02, length: 0.34, radius: 0.41 },
    { type: 'panel', center: -1.32, width: 0.42, top: -0.02, length: 0.34, radius: 0.41 },
    longBack(0.9),
  ],
  [
    cap(1.1, 1.65, 1.95, { zig: [7, 0.1] }),
    { type: 'ball', at: [0, 0.12, -0.39], r: 0.09 },
    {
      type: 'chain',
      points: [
        [0, 0.1, -0.43],
        [0, -0.12, -0.64],
        [0, -0.52, -0.5],
      ],
      r: [0.1, 0.05],
      count: 10,
    },
  ],
  [
    cap(1.15, 1.7, 2.0, { zig: [7, 0.1] }),
    { type: 'ball', at: [0.35, 0.14, -0.08], r: 0.075 },
    { type: 'ball', at: [-0.35, 0.14, -0.08], r: 0.075 },
    {
      type: 'chain',
      points: [
        [0.41, 0.12, -0.1],
        [0.62, -0.18, -0.1],
        [0.5, -0.62, -0.06],
      ],
      r: [0.1, 0.05],
      count: 10,
    },
    {
      type: 'chain',
      points: [
        [-0.41, 0.12, -0.1],
        [-0.62, -0.18, -0.1],
        [-0.5, -0.62, -0.06],
      ],
      r: [0.1, 0.05],
      count: 10,
    },
  ],
  [cap(1.1, 1.65, 1.95, { zig: [6, 0.08] }), { type: 'ball', at: [0, 0.4, -0.12], r: 0.16 }],
  [
    cap(1.15, 1.7, 2.0, { zig: [6, 0.08] }),
    { type: 'ball', at: [0.24, 0.33, -0.06], r: 0.13 },
    { type: 'ball', at: [-0.24, 0.33, -0.06], r: 0.13 },
  ],
  [cap(1.2, 1.7, 2.1, { radius: 0.48 }), ...curls(34, 0.5, 0.13, -0.12)],
  [
    cap(1.0, 1.62, 2.0, { radius: 0.386 }),
    ...[-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1.0].map(
      (t): Cone => ({
        type: 'cone',
        at: [0, Math.cos(t * 1.6 - 0.4) * 0.37, Math.sin(-(t * 1.6 - 0.4)) * 0.37],
        dir: [0, Math.cos(t * 1.6 - 0.4), -Math.sin(t * 1.6 - 0.4)],
        r: 0.075,
        length: 0.2,
      }),
    ),
  ],
  [cap(1.15, 1.7, 2.05, { radius: 0.41 }), ...curls(26, 0.43, 0.09, -0.02)],
  [cap(1.2, 2.25, 2.35, { wave: 0.08, flare: 0.05 }), longBack(0.9, 2.7, 0.05)],
  [
    cap(1.1, 1.7, 2.0, { part: 'right' }),
    { type: 'ball', at: [0.33, 0.2, -0.12], r: 0.085 },
    {
      type: 'chain',
      points: [
        [0.4, 0.18, -0.14],
        [0.6, -0.1, -0.1],
        [0.48, -0.58, 0],
      ],
      r: [0.11, 0.05],
      count: 10,
    },
  ],
  [
    cap(1.1, 1.65, 2.0, { zig: [6, 0.08] }),
    braid([0, -0.02, -0.4], [0, -0.35, -0.47], [0, -0.82, -0.36], 10),
  ],
  [
    cap(1.1, 1.8, 2.0, { part: 'center' }),
    braid([0.3, -0.18, -0.04], [0.36, -0.45, 0.06], [0.28, -0.76, 0.12], 8),
    braid([-0.3, -0.18, -0.04], [-0.36, -0.45, 0.06], [-0.28, -0.76, 0.12], 8),
  ],
  [
    cap(0.95, 1.55, 1.95, { lift: 0.12 }),
    { type: 'ball', at: [0, 0.32, 0.25], r: 0.17, scale: [1.5, 0.9, 1.1] },
  ],
  [cap(1.1, 1.9, 2.1, { part: 'center', flare: 0.02 })],
  [cap(1.15, 1.65, 1.95, { zig: [9, 0.16] }), ...spikes(5, 0.9, 0.13, 0.06, 0.95)],
  [
    cap(1.1, 1.62, 2.0, { zig: [7, 0.12] }),
    {
      type: 'tube',
      points: [
        [0, 0.39, 0.02],
        [0.02, 0.52, 0.06],
        [0.09, 0.58, 0.12],
        [0.12, 0.52, 0.2],
      ],
      r: 0.022,
    },
  ],
  [cap(1.62, 1.95, 2.1, { part: 'right', zig: [5, 0.08] })],
  [cap(1.2, 1.95, 2.05, { flare: 0.04, zig: [6, 0.06] })],
  [
    cap(1.15, 2.2, 2.3, { zig: [6, 0.08] }),
    longBack(0.8),
    { type: 'ball', at: [0, 0.25, -0.36], r: 0.09 },
  ],
  [
    cap(0.85, 1.6, 2.0, { radius: 0.388 }),
    {
      type: 'chain',
      points: [
        [0, 0.38, -0.12],
        [0, 0.48, 0.02],
        [0, 0.43, 0.16],
      ],
      r: [0.06, 0.045],
      count: 6,
    },
  ],
  [],
  [cap(1.25, 1.75, 2.05, { start: 1.2 })],
  [cap(1.0, 1.62, 2.0, { radius: 0.387 })],
  [cap(1.2, 1.85, 2.05, { radius: 0.43, flare: 0.04, wave: 0.05 }), ...curls(10, 0.44, 0.08, 0.05)],
  [cap(1.15, 2.0, 2.2, { zig: [10, 0.1], flare: 0.04 })],
  [cap(1.0, 1.5, 1.85, { zig: [6, 0.08], radius: 0.395 })],
  [
    cap(1.15, 1.7, 2.0, { zig: [6, 0.08] }),
    { type: 'cone', at: [0.22, 0.3, -0.02], dir: [0.45, 1, 0], r: 0.11, length: 0.2 },
    { type: 'cone', at: [-0.22, 0.3, -0.02], dir: [-0.45, 1, 0], r: 0.11, length: 0.2 },
  ],
  [
    cap(1.1, 1.62, 1.9, { zig: [6, 0.08] }),
    { type: 'ball', at: [0, 0.36, -0.2], r: 0.1 },
    {
      type: 'chain',
      points: [
        [0, 0.42, -0.26],
        [0, 0.46, -0.6],
        [0, -0.22, -0.58],
      ],
      r: [0.1, 0.05],
      count: 11,
    },
  ],
  [
    cap(1.2, 1.9, 2.3, { zig: [12, 0.14], flare: 0.03 }),
    ...[-0.18, 0, 0.18].map(
      (x): Cone => ({
        type: 'cone',
        at: [x, -0.28, -0.3],
        dir: [x, -1, -0.5],
        r: 0.06,
        length: 0.18,
      }),
    ),
  ],
];

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** 頭にかぶさる殻。列ごとに下端の角度を変えて、前髪・横・後ろの長さを作る。 */
function capGeometry(part: Cap): THREE.BufferGeometry {
  const columns = 56;
  const rows = 16;
  const radius = part.radius ?? 0.405;
  const start = part.start ?? 0;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= columns; i++) {
    const u = i / columns;
    const phi = u * Math.PI * 2;
    // 顔の正面（phi = π/2）からの角度。
    let signed = phi - Math.PI / 2;
    signed = ((((signed + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    const away = Math.abs(signed);
    let limit =
      away < Math.PI / 2
        ? part.front + (part.side - part.front) * smooth(away / (Math.PI / 2))
        : part.side + (part.back - part.side) * smooth((away - Math.PI / 2) / (Math.PI / 2));
    const frontWeight = Math.max(0, 1 - away / 1.1);
    if (part.zig) {
      const [count, depth] = part.zig;
      const tooth = Math.abs(Math.sin((signed / 1.1) * count * Math.PI * 0.5));
      limit += tooth * depth * frontWeight - depth * 0.5 * frontWeight;
    }
    if (part.part === 'center') limit -= 0.32 * Math.max(0, 1 - Math.abs(signed) / 0.22);
    if (part.part === 'left' || part.part === 'right') {
      const direction = part.part === 'left' ? 1 : -1;
      limit += 0.16 * Math.tanh(signed * 5 * direction) * frontWeight;
    }
    if (part.wave) limit += Math.sin(phi * 7) * part.wave;
    for (let j = 0; j <= rows; j++) {
      const theta = start + (limit - start) * (j / rows);
      const r =
        radius +
        (part.flare ?? 0) * smooth((theta - 1.3) / 1.1) +
        (part.lift ?? 0) * frontWeight * smooth(1 - theta / 1.2);
      positions.push(
        -r * Math.cos(phi) * Math.sin(theta),
        r * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
      );
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = (i + 1) * (rows + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 背中や顔の横に垂れる髪（円筒を切り取った面）。 */
function panelGeometry(part: Panel): THREE.BufferGeometry {
  const columns = 18;
  const rows = 12;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= columns; i++) {
    const u = i / columns - 0.5;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const width = part.width * (1 - v * 0.25);
      const angle = part.center + u * width;
      let y = part.top - v * part.length;
      if (v === 1)
        y += Math.abs(Math.sin(u * Math.PI * 5)) * 0.05 + (part.wave ?? 0) * Math.sin(u * 20);
      const r =
        part.radius + (part.spread ?? 0.02) * v + (part.wave ?? 0) * Math.sin(v * 9 + u * 6) * 0.3;
      positions.push(Math.sin(angle) * r, y, -Math.cos(angle) * r);
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = (i + 1) * (rows + 1) + j;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function bezier(points: [V3, V3, V3], t: number): THREE.Vector3 {
  const [a, b, c] = points;
  const k = 1 - t;
  return new THREE.Vector3(
    k * k * a[0] + 2 * k * t * b[0] + t * t * c[0],
    k * k * a[1] + 2 * k * t * b[1] + t * t * c[1],
    k * k * a[2] + 2 * k * t * b[2] + t * t * c[2],
  );
}

function partGeometries(part: Part): THREE.BufferGeometry[] {
  switch (part.type) {
    case 'cap':
      return [capGeometry(part)];
    case 'panel':
      return [panelGeometry(part)];
    case 'ball': {
      const geometry = new THREE.SphereGeometry(part.r, 16, 12);
      if (part.scale) geometry.scale(...part.scale);
      return [geometry.translate(...part.at)];
    }
    case 'chain':
      return Array.from({ length: part.count }, (_, index) => {
        const t = index / (part.count - 1);
        const point = bezier(part.points, t);
        const r = part.r[0] + (part.r[1] - part.r[0]) * t;
        const geometry = new THREE.SphereGeometry(r, 12, 9);
        if (part.braid) {
          // 左右に少しずつずらして、編み目に見せる。
          geometry.scale(1.15, 0.8, 1);
          point.x += (index % 2 === 0 ? 1 : -1) * r * 0.35;
        }
        return geometry.translate(point.x, point.y, point.z);
      });
    case 'cone': {
      const geometry = new THREE.ConeGeometry(part.r, part.length, 10).translate(
        0,
        part.length / 2,
        0,
      );
      const direction = new THREE.Vector3(...part.dir).normalize();
      geometry.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction),
      );
      return [geometry.translate(...part.at)];
    }
    case 'tube': {
      const curve = new THREE.CatmullRomCurve3(
        part.points.map((point) => new THREE.Vector3(...point)),
      );
      return [new THREE.TubeGeometry(curve, 16, part.r, 6, false)];
    }
  }
}

export interface HairAsset {
  geometry: THREE.BufferGeometry | null;
}

const cache = new Map<number, HairAsset>();

function clean(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(flat.attributes)) {
    if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  }
  if (!flat.attributes.normal) flat.computeVertexNormals();
  return flat;
}

export function hairAsset(index: number): HairAsset {
  const cached = cache.get(index);
  if (cached) return cached;
  const parts = hairStyles[index] ?? hairStyles[0]!;
  const pieces = parts.flatMap(partGeometries).map(clean);
  const geometry = pieces.length > 0 ? mergeGeometries(pieces) : null;
  const asset = { geometry };
  cache.set(index, asset);
  return asset;
}
