/**
 * 灯りの地球儀が使う世界の絵（src/components/map/night-world.webp）を焼く。
 *
 *   pnpm --filter @family-tree/web exec tsx scripts/bake-night-map.ts
 *
 * 国境データ（Natural Earth 1:50m、パブリックドメイン）から、画素ごとに
 *   赤 = 国の番号（0 は海）、緑 = 海岸線までの距離、青 = 国境までの距離
 * を入れておく。陸の点・海岸線・にじみは、この1枚からGPUがその場で計算するので、
 * 開いたときに形を計算し直さなくてよい。国境データを変えたときだけ、焼き直す（ffmpeg を使う）。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { FeatureCollection, Position } from 'geojson';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

const WIDTH = 2048;
const HEIGHT = 1024;
/** 距離は、この度数で頭打ちにする（にじみが届く範囲だけあればよい）。 */
const REACH = 2;
const out = fileURLToPath(new URL('../src/components/map/night-world.webp', import.meta.url));

const topology = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve('world-atlas/countries-50m.json'), 'utf8'),
) as Topology;
const countries = topology.objects.countries as GeometryCollection;
const world = feature(topology, countries) as unknown as FeatureCollection;

/** 日付変更線をまたぐ輪は、東側へつなげる。 */
const unwrap = (ring: Position[]) =>
  ring.some((point, i) => i > 0 && Math.abs(point[0]! - ring[i - 1]![0]!) > 180)
    ? ring.map(([lng, lat]) => [lng! < 0 ? lng! + 360 : lng!, lat!])
    : ring;

const ids = new Uint8Array(WIDTH * HEIGHT);
let id = 0;
for (const country of world.features) {
  if ((country.properties as { name?: string } | null)?.name === 'Antarctica') continue;
  id++;
  if (id > 255) throw new Error('国が多すぎて、1バイトに入りません');
  const { geometry } = country;
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  for (const polygon of polygons) {
    const rings = polygon.map(unwrap);
    for (let y = 0; y < HEIGHT; y++) {
      const lat = 90 - ((y + 0.5) / HEIGHT) * 180;
      const hits: number[] = [];
      for (const ring of rings)
        for (let i = 1; i < ring.length; i++) {
          const [x1, y1] = ring[i - 1] as [number, number];
          const [x2, y2] = ring[i] as [number, number];
          if (y1 > lat !== y2 > lat) hits.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1));
        }
      hits.sort((a, b) => a - b);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const from = Math.ceil(((hits[i]! + 180) / 360) * WIDTH - 0.5);
        const to = Math.floor(((hits[i + 1]! + 180) / 360) * WIDTH - 0.5);
        for (let x = from; x <= to; x++) ids[y * WIDTH + (((x % WIDTH) + WIDTH) % WIDTH)] = id;
      }
    }
  }
}

/** 線までの距離（度）。経度の縮みを入れた、行ごと・列ごとの距離変換。 */
function distances(lines: Position[][]): Float64Array {
  const far = 1e9;
  const field = new Float64Array(WIDTH * HEIGHT).fill(far);
  const degree = 360 / WIDTH;
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const [x1, y1] = line[i - 1] as [number, number];
      const [x, y2] = line[i] as [number, number];
      const x2 = x - Math.round((x - x1) / 360) * 360;
      // 南極の海岸と、地図の端の継ぎ目は描かない。
      if (y1 < -58 || (Math.abs(Math.abs(x1) - 180) < 1e-6 && Math.abs(x2 - x1) < 1e-6)) continue;
      const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (degree / 3)) + 1;
      for (let s = 0; s <= steps; s++) {
        const px = Math.floor((x1 + ((x2 - x1) * s) / steps + 180) / degree);
        const py = Math.floor((90 - (y1 + ((y2 - y1) * s) / steps)) / degree);
        if (py >= 0 && py < HEIGHT) field[py * WIDTH + (((px % WIDTH) + WIDTH) % WIDTH)] = 0;
      }
    }
  const window = Math.ceil(REACH / degree);
  const across = new Float64Array(WIDTH * HEIGHT).fill(far);
  for (let y = 0; y < HEIGHT; y++) {
    const squeeze = degree * Math.cos(((90 - (y + 0.5) * degree) * Math.PI) / 180);
    // 行の中での距離は、左からと右からの2回でわかる（地球を1周つなげる）。
    for (const way of [1, -1]) {
      let run = far;
      for (let i = 0; i < WIDTH * 2; i++) {
        const x = way === 1 ? i % WIDTH : WIDTH - 1 - (i % WIDTH);
        run = field[y * WIDTH + x] === 0 ? 0 : run + 1;
        const at = y * WIDTH + x;
        across[at] = Math.min(across[at]!, run * squeeze);
      }
    }
  }
  const result = new Float64Array(WIDTH * HEIGHT);
  for (let x = 0; x < WIDTH; x++)
    for (let y = 0; y < HEIGHT; y++) {
      let best = far;
      const top = Math.max(0, y - window);
      const bottom = Math.min(HEIGHT - 1, y + window);
      for (let j = top; j <= bottom; j++)
        best = Math.min(best, Math.hypot(across[j * WIDTH + x]!, (j - y) * degree));
      result[y * WIDTH + x] = best;
    }
  return result;
}

const linesOf = (keep: (a: unknown, b: unknown) => boolean) =>
  mesh(topology, countries, keep).coordinates as Position[][];
const coast = distances(linesOf((a, b) => a === b));
const border = distances(linesOf((a, b) => a !== b));

// 近いところほど細かく刻む（平方根）。52段にそろえると、見た目を変えずに小さく縮む。
const pack = (value: number) => Math.round(Math.sqrt(Math.min(1, value / REACH)) * 51) * 5;
const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);
for (let i = 0; i < WIDTH * HEIGHT; i++) {
  pixels[i * 3] = ids[i]!;
  pixels[i * 3 + 1] = pack(coast[i]!);
  pixels[i * 3 + 2] = pack(border[i]!);
}
// 国の番号が1つもずれないよう、劣化しない WebP にする。
execFileSync(
  'ffmpeg',
  // biome-ignore format: 引数は1行で読めるほうがよい
  ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${WIDTH}x${HEIGHT}`, '-i', '-',
   '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', '-quality', '100', '-pix_fmt', 'bgra', out],
  { input: pixels },
);
console.log(`${out}  ${Math.round(statSync(out).size / 1024)}KB  ${id}か国`);
