/**
 * ひろばの建物・小物の形を作る（`pnpm --filter @family-tree/web assets:world`）。
 *
 * 形を組み立てて1つにまとめ、すみの陰り（AO）と、夜の灯りが地面に落とす光を、先に計算して焼きこむ。
 * 書き出す world.bin は、gzip した「見出し（JSON）＋頂点」。読むのは src/components/plaza/look/world.ts。
 * glTF にしないのは、圧縮（Meshopt・KTX2）を解くのに WebAssembly が要り、公開用の CSP（script-src 'self'）で
 * 止まるため。gzip なら、ブラウザの DecompressionStream だけで読める。
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import {
  benches,
  buildings,
  lamps,
  onPath,
  PLAZA_RADIUS,
  portals,
  trees,
} from '@family-tree/plaza';
import * as THREE from 'three';
import {
  bulletinBoard,
  checkersCottage,
  chessTower,
  gardenArch,
  lighthouse,
  mine,
  storeStall,
  subDock,
} from './buildings';
import { Kit, type Mesh, noise3 } from './kit';
import { placeSquare } from './square';

const rays = Number(process.argv.find((arg) => arg.startsWith('--rays='))?.slice(7) ?? 48);
const out = fileURLToPath(new URL('../../src/components/plaza/assets/world.bin', import.meta.url));

const kit = new Kit(20261224);
const tally: string[] = [];
let counted = 0;
const count = (name: string) => {
  let total = 0;
  for (const part of kit.parts.values())
    total += (part.mesh.index.length + part.mesh.fine.length) / 3;
  tally.push(`${name} ${total - counted}`);
  counted = total;
};
placeSquare(kit, count);
const models: Record<string, (kit: Kit) => void> = {
  checkers: checkersCottage,
  chess: chessTower,
  trolley: mine,
  garden: gardenArch,
  'deep-line': lighthouse,
  subdive: subDock,
  store: storeStall,
  board: bulletinBoard,
};
for (const spec of [...portals, ...buildings]) {
  const model = models[spec.id];
  if (!model) continue;
  kit.label = spec.id;
  kit.group({ at: [spec.body.x, 0, spec.body.z], rot: [0, spec.rotation, 0] }, () => model(kit));
  count(spec.id);
}
console.log(tally.join(' / '));
if (process.argv.includes('--count')) process.exit();

/* 陰りを焼く --------------------------------------------------------------- */

const world = kit.parts.get('world')!.mesh;
const solid = new THREE.BufferGeometry();
{
  // 動く部品（閉じた扉など）と地面も、光をさえぎる物に入れる。
  const position = [...world.position];
  const index = [...world.index];
  for (const [name, part] of kit.parts) {
    if (name === 'world' || name.startsWith('flag')) continue;
    const start = position.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < part.mesh.position.length; i += 3) {
      v.fromArray(part.mesh.position, i).applyMatrix4(part.pivot);
      position.push(v.x, v.y, v.z);
    }
    for (const i of part.mesh.index) index.push(i + start);
  }
  const start = position.length / 3;
  position.push(-60, 0, -60, 60, 0, -60, 60, 0, 60, -60, 0, 60);
  index.push(start, start + 2, start + 1, start, start + 3, start + 2);
  solid.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  solid.setIndex(index);
}
const started = Date.now();
const shared = (array: ArrayLike<number>, type: typeof Float32Array | typeof Uint32Array) => {
  const buffer = new SharedArrayBuffer(array.length * 4);
  // 型の上では、共有メモリを受け取る組み立て方を選べないので、ここだけ型を外す。
  new (type as Float32ArrayConstructor)(buffer as unknown as ArrayBuffer).set(array);
  return buffer;
};
const solidPosition = shared(solid.attributes.position!.array, Float32Array);
const solidIndex = shared(solid.index!.array, Uint32Array);

/** それぞれの点の、明るさ（1 ＝ さえぎる物なし）と、真上があいているか。 */
async function openness(points: number[], normals: number[]): Promise<Float32Array> {
  const total = points.length / 3;
  const result = new SharedArrayBuffer(total * 8);
  const data = {
    position: solidPosition,
    index: solidIndex,
    points: shared(points, Float32Array),
    normals: shared(normals, Float32Array),
    rays,
    reach: 1.5,
    result,
  };
  const hands = 4;
  await Promise.all(
    Array.from({ length: hands }, (_, hand) => {
      const [from, to] = [
        Math.floor((total * hand) / hands),
        Math.floor((total * (hand + 1)) / hands),
      ];
      return new Promise((done, fail) => {
        const worker = new Worker(new URL('./openness.mjs', import.meta.url), {
          workerData: { ...data, from, to },
        });
        worker.on('message', done);
        worker.on('error', fail);
      });
    }),
  );
  return new Float32Array(result);
}

const baked = new Map<string, { ao: number[]; sky: number[] }>();
{
  const points: number[] = [];
  const normals: number[] = [];
  const v = new THREE.Vector3();
  for (const part of kit.parts.values()) {
    const { position, normal } = part.mesh;
    for (let i = 0; i < position.length; i += 3) {
      points.push(...v.fromArray(position, i).applyMatrix4(part.pivot).toArray());
      normals.push(...v.fromArray(normal, i).transformDirection(part.pivot).toArray());
    }
  }
  const result = await openness(points, normals);
  let at = 0;
  for (const [name, part] of kit.parts) {
    const total = part.mesh.position.length / 3;
    const flag = name.startsWith('flag');
    baked.set(name, {
      ao: Array.from({ length: total }, (_, i) => (flag ? 1 : result[(at + i) * 2]!)),
      sky: Array.from({ length: total }, (_, i) => (flag ? 0 : result[(at + i) * 2 + 1]!)),
    });
    at += total;
  }
}

/* 地面の下絵 ---------------------------------------------------------------- */

/** 下絵がおおう範囲（-SPAN〜SPAN m）と、細かさ。 */
const SPAN = 42;
const MASK = 384;
/** 赤＝道、緑＝草の生えぐあい、青＝陰り。 */
const mask = new Uint8Array(MASK * MASK * 4);
/** 灯り：赤＝明るさ（平方根）、緑・青＝来る向き、アルファ＝炎の赤み。 */
const LIGHT = 128;
const light = new Uint8Array(LIGHT * LIGHT * 4);
const spots = [...portals, ...buildings];
const smooth = THREE.MathUtils.smoothstep;
{
  // 物のそばの地面だけ、陰りを計算する。
  const near = (x: number, z: number) =>
    spots.some((spec) => Math.hypot(spec.body.x - x, spec.body.z - z) < 7) ||
    [...benches, ...lamps].some((spec) => Math.hypot(spec.x - x, spec.z - z) < 2);
  const cells: number[] = [];
  for (let j = 0; j < MASK; j++)
    for (let i = 0; i < MASK; i++)
      if (near(((i + 0.5) / MASK) * SPAN * 2 - SPAN, ((j + 0.5) / MASK) * SPAN * 2 - SPAN))
        cells.push(j * MASK + i);
  const shades = new Float32Array(MASK * MASK).fill(1);
  const result = await openness(
    cells.flatMap((cell) => [
      (((cell % MASK) + 0.5) / MASK) * SPAN * 2 - SPAN,
      0.004,
      ((Math.floor(cell / MASK) + 0.5) / MASK) * SPAN * 2 - SPAN,
    ]),
    cells.flatMap(() => [0, 1, 0]),
  );
  cells.forEach((cell, i) => {
    shades[cell] = result[i * 2]!;
  });
  for (let j = 0; j < MASK; j++)
    for (let i = 0; i < MASK; i++) {
      const x = ((i + 0.5) / MASK) * SPAN * 2 - SPAN;
      const z = ((j + 0.5) / MASK) * SPAN * 2 - SPAN;
      const r = Math.hypot(x, z);
      const wobble = noise3(x * 0.8, 3, z * 0.8) * 0.42 + noise3(x * 2.3, 5, z * 2.3) * 0.2;
      let path = 0;
      for (const half of [-0.2, 0.1, 0.4, 0.7])
        if (onPath(x, z, 1.05 + half * 0.8 + wobble)) path += 0.25;
      for (const spec of spots) {
        if (Math.hypot(spec.x, spec.z) < PLAZA_RADIUS) continue;
        const d = Math.hypot(spec.body.x - x, spec.body.z - z);
        const t = Math.hypot(spec.trigger.x - x, spec.trigger.z - z);
        path = Math.max(
          path,
          1 - smooth(d + wobble, spec.body.r + 0.35, spec.body.r + 1.25),
          1 - smooth(t + wobble, 1.35, 2.1),
        );
      }
      path = Math.max(path, 1 - smooth(r + wobble * 0.5, PLAZA_RADIUS + 0.55, PLAZA_RADIUS + 1.15));
      let shade = shades[j * MASK + i]!;
      // 木の下は、うっすら暗い。
      for (const tree of trees) {
        const d = Math.hypot(tree.x - x, tree.z - z) / tree.scale;
        if (d < 2.4) shade *= 1 - 0.32 * (1 - smooth(d, 0.4, 2.4));
      }
      const k = (j * MASK + i) * 4;
      mask[k] = Math.round(path * 255);
      mask[k + 1] = Math.round(
        (1 - smooth(path, 0.15, 0.62)) * (r < PLAZA_RADIUS + 0.75 ? 0 : 1) * 255,
      );
      mask[k + 2] = Math.round(Math.max(0, Math.min(1, shade)) * 255);
      mask[k + 3] = 255;
    }
  for (let j = 0; j < LIGHT; j++)
    for (let i = 0; i < LIGHT; i++) {
      const x = ((i + 0.5) / LIGHT) * SPAN * 2 - SPAN;
      const z = ((j + 0.5) / LIGHT) * SPAN * 2 - SPAN;
      let warm = 0;
      let ember = 0;
      let [dx, dz, total] = [0, 0, 1e-4];
      for (const source of kit.lights) {
        const d = Math.hypot(source.x - x, source.z - z);
        if (d > source.radius) continue;
        const height = Math.max(0.6, source.y);
        const window = (1 - (d / source.radius) ** 2) ** 2;
        const power = ((source.power * window) / (1 + (d * d) / (height * height * 0.9))) * 0.8;
        if (source.ember) ember += power;
        else warm += power;
        dx += ((source.x - x) / (d + 0.5)) * power;
        dz += ((source.z - z) / (d + 0.5)) * power;
        total += power;
      }
      const k = (j * LIGHT + i) * 4;
      light[k] = Math.round(Math.sqrt(Math.min(1, warm / 2.5)) * 255);
      light[k + 1] = Math.round(((dx / total) * 0.5 + 0.5) * 255);
      light[k + 2] = Math.round(((dz / total) * 0.5 + 0.5) * 255);
      light[k + 3] = Math.round(Math.sqrt(Math.min(1, ember / 2.5)) * 255);
    }
}

/* 書き出し ------------------------------------------------------------------ */

const chunks: Buffer[] = [];
let offset = 0;
/**
 * 数の列を足す。gzip が効くように、成分ごとに分け、となりとの差にしてから、
 * 上の桁と下の桁も分けて並べる（読む側の unpack と対）。
 */
function put(
  array: Uint8Array | Int8Array | Int16Array | Uint32Array,
  parts: number,
): [number, number] {
  const width = array.BYTES_PER_ELEMENT;
  const count = array.length / parts;
  const bytes = new Uint8Array(array.length * width);
  const limit = 2 ** (width * 8);
  for (let c = 0; c < parts; c++) {
    let last = 0;
    for (let i = 0; i < count; i++) {
      const value = array[i * parts + c]!;
      // 差は、0 のまわりの小さな正の数にする（ジグザグ）。
      let delta = (((value - last) % limit) + limit) % limit;
      delta = delta >= limit / 2 ? (limit - delta) * 2 - 1 : delta * 2;
      last = value;
      for (let b = 0; b < width; b++)
        bytes[(c * width + b) * count + i] = Math.floor(delta / 256 ** b) & 255;
    }
  }
  const at: [number, number] = [offset, array.length];
  chunks.push(Buffer.from(bytes));
  offset += bytes.length;
  return at;
}

function encode(name: string, mesh: Mesh) {
  const count = mesh.position.length / 3;
  const { ao, sky } = baked.get(name)!;
  let extent = 0;
  for (const value of mesh.position) extent = Math.max(extent, Math.abs(value));
  const position = new Int16Array(count * 4);
  const normal = new Int8Array(count * 4);
  const uv = new Int16Array(count * 2);
  const color = new Uint8Array(count * 4);
  const surface = new Uint8Array(count * 4);
  const byte = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255);
  /** 目に見えない細かさを捨てて、よく縮むようにする。 */
  const coarsely = (value: number, step: number) => Math.round(value / step) * step;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 4 + k] = Math.round((mesh.position[i * 3 + k]! / extent) * 32767);
      normal[i * 4 + k] = coarsely(mesh.normal[i * 3 + k]! * 124, 4);
      color[i * 4 + k] = byte(Math.sqrt(mesh.color[i * 3 + k]!));
    }
    normal[i * 4 + 3] = sky[i]! * 127;
    uv[i * 2] = coarsely(Math.max(-15.9, Math.min(15.9, mesh.uv[i * 2]!)) * 2048, 8);
    uv[i * 2 + 1] = coarsely(Math.max(-15.9, Math.min(15.9, mesh.uv[i * 2 + 1]!)) * 2048, 8);
    color[i * 4 + 3] = Math.min(255, coarsely(byte(ao[i]!), 8));
    surface[i * 4] = mesh.surface[i * 4]!;
    for (let k = 1; k < 4; k++) surface[i * 4 + k] = byte(mesh.surface[i * 4 + k]!);
  }
  return {
    extent,
    position: put(position, 4),
    normal: put(normal, 4),
    uv: put(uv, 2),
    color: put(color, 4),
    surface: put(surface, 4),
    index: put(new Uint32Array([...mesh.index, ...mesh.fine]), 1),
    /** ここまでが大きな形。残りは小さな物（軽い画質では描かない）。 */
    coarse: mesh.index.length,
  };
}

const parts = [...kit.parts].map(([name, part]) => ({
  name,
  pivot: part.pivot.toArray(),
  ...encode(name, part.mesh),
}));
const header = {
  /** 地形（packages/plaza の world.ts）が変わったら作り直す目印。look/world.test.ts が確かめる。 */
  layout: [...portals, ...buildings].map((spec) => [
    spec.id,
    Math.round(spec.x * 100),
    Math.round(spec.z * 100),
  ]),
  counts: { benches: benches.length, lamps: lamps.length, trees: trees.length },
  parts,
  signs: kit.signs,
  mask: { size: MASK, span: SPAN, data: put(mask, 4) },
  light: { size: LIGHT, span: SPAN, data: put(light, 4) },
  glows: kit.lights
    // 水の底の灯りは、水面が光るので、にじみは描かない。
    .filter((source) => source.y > 0.4)
    .map(({ x, y, z, power, ember }) => [
      ...[x, y, z, power].map((v) => Math.round(v * 100) / 100),
      ember ? 1 : 0,
    ]),
};
const json = Buffer.from(JSON.stringify(header));
const length = Buffer.alloc(4);
length.writeUInt32LE(json.length);
const packed = gzipSync(Buffer.concat([length, json, ...chunks]), { level: 9 });
writeFileSync(out, packed);
console.log(
  `world.bin ${packed.length >> 10}KB  三角形 ${parts.map((part) => `${part.name} ${part.coarse / 3}+${(part.index[1] - part.coarse) / 3}`).join(' / ')}  頂点 ${world.position.length / 3}  ${Date.now() - started}ms`,
);
