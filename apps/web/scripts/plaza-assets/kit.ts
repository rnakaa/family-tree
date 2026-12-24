import { seededRandom } from '@family-tree/plaza';
import * as THREE from 'three';
import { type Layer, layers } from '../../src/components/plaza/look/layers';

/**
 * ひろばの建物と小物を組み立てる道具。板1枚・石1個ずつを、角を少し落として置いていき、
 * 最後にひとつの大きな形へまとめる。材質（木・石など）は頂点に持たせるので、描くのは1回で済む。
 */

export interface Surface {
  layer: Layer;
  color: string;
  rough?: number;
  metal?: number;
  /** 夜に光る強さ（窓・ランタン）。metal とは同時に使えない。 */
  glow?: number;
  /** 模様の1枚分の大きさ（m）。 */
  scale?: number;
  /** 部品ごとの明るさのばらつき。 */
  vary?: number;
  /** 風でゆれる量（0〜1）。上の辺をとめた布に使う。 */
  sway?: number;
}

export type Vec = [number, number, number];
export interface Place {
  at?: Vec;
  rot?: Vec;
  scale?: number | Vec;
}

function matrixOf({ at = [0, 0, 0], rot = [0, 0, 0], scale = 1 }: Place): THREE.Matrix4 {
  const s = typeof scale === 'number' ? ([scale, scale, scale] as Vec) : scale;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...s),
  );
}

export interface Light {
  x: number;
  y: number;
  z: number;
  power: number;
  radius: number;
  /** ember：炎の赤み（坑道）。 */
  ember?: boolean;
}

/** 頂点の列（位置3・法線3・uv2・色3・材質4、すべてメートルと0〜1）。 */
export class Mesh {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  color: number[] = [];
  surface: number[] = [];
  index: number[] = [];
  /** 小さな物（びょう・小石・果物など）の三角形。軽い画質では描かない。 */
  fine: number[] = [];
}

export class Kit {
  /** 動かない物は 'world' に、扉などの動く物は別の名前に入れる。 */
  readonly parts = new Map<string, { mesh: Mesh; pivot: THREE.Matrix4 }>();
  readonly lights: Light[] = [];
  /** 文字を貼る看板（どの建物の看板か・置き場所・横幅）。 */
  readonly signs: { id: string; matrix: number[]; width: number }[] = [];
  label = '';
  readonly random: () => number;
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private current: Mesh;
  /** 動く部品の、軸の逆行列。 */
  private local: THREE.Matrix4 | null = null;

  constructor(seed = 7) {
    this.random = seededRandom(seed);
    this.current = new Mesh();
    this.parts.set('world', { mesh: this.current, pivot: new THREE.Matrix4() });
  }

  spread(amount: number): number {
    return (this.random() - 0.5) * 2 * amount;
  }

  group(place: Place, build: () => void): void {
    this.stack.push(this.stack.at(-1)!.clone().multiply(matrixOf(place)));
    build();
    this.stack.pop();
  }

  /** 動く部品。place が軸（扉のちょうつがいなど）になる。 */
  part(name: string, place: Place, build: () => void): void {
    this.group(place, () => {
      const pivot = this.stack.at(-1)!.clone();
      const mesh = new Mesh();
      this.parts.set(name, { mesh, pivot });
      const before = this.current;
      this.current = mesh;
      this.local = pivot.clone().invert();
      build();
      this.current = before;
      this.local = null;
    });
  }

  light(at: Vec, power: number, radius: number, ember = false): void {
    const p = new THREE.Vector3(...at).applyMatrix4(this.stack.at(-1)!);
    this.lights.push({ x: p.x, y: p.y, z: p.z, power, radius, ember });
  }

  sign(place: Place, width: number): void {
    const matrix = this.stack.at(-1)!.clone().multiply(matrixOf(place));
    this.signs.push({ id: this.label, matrix: matrix.toArray(), width });
  }

  /** 形を足す。uv はメートルで持ってくる（scale で割る）。 */
  add(geometry: THREE.BufferGeometry, surface: Surface, place: Place = {}): void {
    const matrix = this.stack.at(-1)!.clone().multiply(matrixOf(place));
    if (this.local) matrix.premultiply(this.local);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    const normal = geometry.attributes.normal as THREE.BufferAttribute;
    const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
    const tint = geometry.attributes.color as THREE.BufferAttribute | undefined;
    const target = this.current;
    const start = target.position.length / 3;
    const base = new THREE.Color(surface.color);
    const vary = 1 + this.spread(surface.vary ?? 0.05);
    const warm = this.spread((surface.vary ?? 0.05) * 0.35);
    const scale = surface.scale ?? 1.2;
    const shift = [this.random(), this.random()];
    const v = new THREE.Vector3();
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < position.count; i++) {
      low = Math.min(low, position.getY(i));
      high = Math.max(high, position.getY(i));
    }
    const slot = surface.glow ? 0.5 + surface.glow * 0.5 : (surface.metal ?? 0) * 0.49;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      // 布は、とめてある上の辺から下へいくほど、大きくゆれる。
      const sway = surface.sway
        ? surface.sway * Math.min(1, (high - v.y) / Math.max(0.01, high - low))
        : 0;
      v.applyMatrix4(matrix);
      target.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      target.normal.push(v.x, v.y, v.z);
      target.uv.push(
        (uv?.getX(i) ?? 0) / scale + shift[0]!,
        (uv?.getY(i) ?? 0) / scale + shift[1]!,
      );
      target.color.push(
        Math.min(1, base.r * vary * (1 + warm) * (tint ? tint.getX(i) : 1)),
        Math.min(1, base.g * vary * (tint ? tint.getY(i) : 1)),
        Math.min(1, base.b * vary * (1 - warm) * (tint ? tint.getZ(i) : 1)),
      );
      target.surface.push(layers.indexOf(surface.layer), surface.rough ?? 0.85, slot, sway);
    }
    geometry.computeBoundingSphere();
    const size = geometry.boundingSphere!.radius * new THREE.Vector3().setFromMatrixScale(matrix).x;
    const index = size < 0.085 ? target.fine : target.index;
    const flip = matrix.determinant() < 0;
    const count = geometry.index ? geometry.index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(
        (k) => start + (geometry.index ? geometry.index.getX(i + k) : i + k),
      );
      index.push(a!, flip ? c! : b!, flip ? b! : c!);
    }
  }

  /** 角を落とした箱。木目は、いちばん長い向きに通る。 */
  box(
    size: Vec,
    surface: Surface,
    place: Place = {},
    options: { ch?: number; seg?: Vec } = {},
  ): void {
    this.add(
      chamferBox(size, options.ch ?? Math.min(0.02, Math.min(...size) * 0.25), options.seg),
      surface,
      place,
    );
  }

  /** 角を落とさない、薄い板（瓦など、たくさん並べる物）。 */
  slab(size: Vec, surface: Surface, place: Place = {}): void {
    const geometry = new THREE.BoxGeometry(...size);
    worldUv(geometry);
    this.add(geometry, surface, place);
  }

  /** 回転体。点は [半径, 高さ] を下から上へ。角ばった所は、折り目として残す。 */
  lathe(
    points: [number, number][],
    surface: Surface,
    place: Place = {},
    segments = 24,
    arc = Math.PI * 2,
  ): void {
    this.add(creasedLathe(points, segments, arc), surface, place);
  }

  cylinder(
    top: number,
    bottom: number,
    height: number,
    surface: Surface,
    place: Place = {},
    segments = 12,
  ): void {
    const ch = Math.min(0.015, height * 0.2, Math.max(top, bottom) * 0.2);
    this.lathe(
      [
        [0, 0],
        [Math.max(0, bottom - ch), 0],
        [bottom, ch],
        [top, height - ch],
        [Math.max(0, top - ch), height],
        [0, height],
      ],
      surface,
      place,
      segments,
    );
  }

  sphere(
    radius: number,
    surface: Surface,
    place: Place = {},
    detail: [number, number] = [14, 10],
  ): void {
    const geometry = new THREE.SphereGeometry(radius, ...detail);
    scaleUv(geometry, radius * 6, radius * 3);
    this.add(geometry, surface, place);
  }

  tube(
    points: Vec[],
    radius: number,
    surface: Surface,
    options: { segments?: number; sides?: number; closed?: boolean } = {},
  ): void {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      options.closed,
    );
    const segments = options.segments ?? points.length * 2;
    const geometry = new THREE.TubeGeometry(
      curve,
      segments,
      radius,
      options.sides ?? 5,
      options.closed,
    );
    const uv = geometry.attributes.uv as THREE.BufferAttribute;
    const length = curve.getLength();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * radius * 6, uv.getX(i) * length);
    this.add(geometry, surface);
  }

  torus(
    radius: number,
    tube: number,
    surface: Surface,
    place: Place = {},
    segments: [number, number] = [6, 24],
    arc = Math.PI * 2,
  ): void {
    const geometry = new THREE.TorusGeometry(radius, tube, segments[0], segments[1], arc);
    scaleUv(geometry, radius * 6, tube * 6);
    this.add(geometry, surface, place);
  }

  extrude(
    shape: THREE.Shape,
    depth: number,
    surface: Surface,
    place: Place = {},
    options: { bevel?: number; curve?: number } = {},
  ): void {
    const bevel = options.bevel ?? 0.01;
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.001, depth - bevel * 2),
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 1,
      curveSegments: options.curve ?? 8,
    }).translate(0, 0, bevel);
    geometry.computeVertexNormals();
    this.add(geometry, surface, place);
  }
}

export function scaleUv(geometry: THREE.BufferGeometry, u: number, v: number): void {
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}

/** 面の向きに合わせて、上・横・前から模様を貼る（単位はメートル、縦が長い向き）。 */
export function worldUv(geometry: THREE.BufferGeometry): void {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const long = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
    const facing = n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2;
    const axes = [0, 1, 2].filter((axis) => axis !== facing);
    const v = axes.includes(long) ? long : axes[1]!;
    const u = axes.find((axis) => axis !== v)!;
    uv[i * 2] = position.getComponent(i, u);
    uv[i * 2 + 1] = position.getComponent(i, v);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 角を45度に落とした箱。面の法線をそのまま使うので、少ない頂点でも角がなめらかに光る。 */
export function chamferBox(size: Vec, ch: number, seg: Vec = [1, 1, 1]): THREE.BufferGeometry {
  const half = size.map((value) => value / 2);
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const grid: number[][][][] = [];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    grid[a] = [];
    for (let s = 0; s < 2; s++) {
      grid[a]![s] = [];
      for (let i = 0; i <= seg[b]!; i++) {
        grid[a]![s]![i] = [];
        for (let j = 0; j <= seg[c]!; j++) {
          const p = [0, 0, 0];
          const n = [0, 0, 0];
          n[a] = s ? 1 : -1;
          p[a] = half[a]! * n[a]!;
          p[b] = (half[b]! - ch) * ((i / seg[b]!) * 2 - 1);
          p[c] = (half[c]! - ch) * ((j / seg[c]!) * 2 - 1);
          grid[a]![s]![i]![j] = position.length / 3;
          position.push(...p);
          normal.push(...n);
        }
      }
    }
  }
  const at = (i: number) => new THREE.Vector3().fromArray(position, i * 3);
  const tri = (i: number, j: number, k: number) => {
    const p = at(i);
    const out = at(j).sub(p).cross(at(k).sub(p));
    const face = new THREE.Vector3();
    for (const n of [i, j, k]) face.add(new THREE.Vector3().fromArray(normal, n * 3));
    if (out.dot(face) >= 0) index.push(i, j, k);
    else index.push(i, k, j);
  };
  const quad = (i: number, j: number, k: number, l: number) => {
    tri(i, j, k);
    tri(i, k, l);
  };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (let s = 0; s < 2; s++) {
      const g = grid[a]![s]!;
      for (let i = 0; i < seg[b]!; i++)
        for (let j = 0; j < seg[c]!; j++)
          quad(g[i]![j]!, g[i + 1]![j]!, g[i + 1]![j + 1]!, g[i]![j + 1]!);
      for (let t = 0; t < 2; t++) {
        const h = grid[b]![t]!;
        const i = t ? seg[b]! : 0;
        const j = s ? seg[a]! : 0;
        for (let k = 0; k < seg[c]!; k++) quad(g[i]![k]!, g[i]![k + 1]!, h[k + 1]![j]!, h[k]![j]!);
      }
    }
  }
  for (const sx of [0, 1])
    for (const sy of [0, 1])
      for (const sz of [0, 1])
        tri(
          grid[0]![sx]![sy ? seg[1] : 0]![sz ? seg[2] : 0]!,
          grid[1]![sy]![sz ? seg[2] : 0]![sx ? seg[0] : 0]!,
          grid[2]![sz]![sx ? seg[0] : 0]![sy ? seg[1] : 0]!,
        );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  worldUv(geometry);
  return geometry;
}

/** 回転体。となりの面との角度が40度より大きい所は、角として残す。 */
export function creasedLathe(
  points: [number, number][],
  segments: number,
  arc = Math.PI * 2,
): THREE.BufferGeometry {
  const faces = points.slice(1).map(([r, y], i) => {
    const [r0, y0] = points[i]!;
    const n = new THREE.Vector2(y - y0, r0 - r);
    return n.lengthSq() < 1e-12 ? new THREE.Vector2(0, 1) : n.normalize();
  });
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const widest = Math.max(...points.map(([r]) => r));
  let along = 0;
  const cos = Math.cos((40 / 180) * Math.PI);
  faces.forEach((face, f) => {
    const [r0, y0] = points[f]!;
    const [r1, y1] = points[f + 1]!;
    const length = Math.hypot(r1 - r0, y1 - y0);
    const soft = (other: THREE.Vector2 | undefined) =>
      other && other.dot(face) > cos ? face.clone().add(other).normalize() : face;
    const n0 = soft(faces[f - 1]);
    const n1 = soft(faces[f + 1]);
    const start = position.length / 3;
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * arc;
      const [sin, cosA] = [Math.sin(angle), Math.cos(angle)];
      for (const [r, y, n, v] of [
        [r0, y0, n0, along],
        [r1, y1, n1, along + length],
      ] as const) {
        position.push(sin * r, y, cosA * r);
        normal.push(sin * n.x, n.y, cosA * n.x);
        uv.push(angle * widest, v);
      }
    }
    for (let i = 0; i < segments; i++) {
      const k = start + i * 2;
      if (r0 > 1e-6) index.push(k, k + 2, k + 1);
      if (r1 > 1e-6) index.push(k + 1, k + 2, k + 3);
    }
    along += length;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** 箱を、縦の軸のまわりに丸める（塔の石や、池のふちの石）。x が弧に、z が外向きになる。 */
export function bend(geometry: THREE.BufferGeometry, radius: number): THREE.BufferGeometry {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const angle = position.getX(i) / radius;
    const r = radius + position.getZ(i);
    position.setXYZ(i, Math.sin(angle) * r, position.getY(i), Math.cos(angle) * r);
    const nx = normal.getX(i);
    const nz = normal.getZ(i);
    normal.setXYZ(
      i,
      nx * Math.cos(angle) + nz * Math.sin(angle),
      normal.getY(i),
      -nx * Math.sin(angle) + nz * Math.cos(angle),
    );
  }
  return geometry;
}

/** なめらかな、くり返しのない乱れ（岩や地面のでこぼこ）。 */
export function noise3(x: number, y: number, z: number): number {
  const hash = (i: number, j: number, k: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const plane = (k: number) =>
    mix(
      mix(hash(ix, iy, k), hash(ix + 1, iy, k), fx),
      mix(hash(ix, iy + 1, k), hash(ix + 1, iy + 1, k), fx),
      fy,
    );
  return mix(plane(iz), plane(iz + 1), fz) * 2 - 1;
}
