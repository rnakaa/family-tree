/**
 * ひろばの質感の絵を作る（`pnpm --filter @family-tree/web assets:surfaces`）。
 *
 * Poly Haven（CC0）の写真の素材を取りに行き、むらをならして、10種類を縦に1列に並べた2枚の WebP にする。
 *   surfaces-color.webp  色（明るさの平均を0.5にそろえる。物の色は、形のほうの頂点の色で付ける）
 *   surfaces-normal.webp 赤・緑＝法線のXY、青＝粗さ
 * 1枚の配列テクスチャとして読むので、建物も小物も、1回の描画で全部の材質を使える。
 */
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SIZE = 512;
const out = fileURLToPath(new URL('../../src/components/plaza/assets/', import.meta.url));

/** 並び順は src/components/plaza/look/layers.ts と同じ。 */
const layers: { id: string; asset: string; saturation: number; contrast: number }[] = [
  { id: 'plaster', asset: 'painted_plaster_wall', saturation: 0.4, contrast: 1.5 },
  { id: 'stone', asset: 'rock_08', saturation: 0.45, contrast: 0.85 },
  { id: 'wood', asset: 'oak_veneer_01', saturation: 0.45, contrast: 1.25 },
  { id: 'timber', asset: 'rough_wood', saturation: 0.45, contrast: 0.95 },
  { id: 'metal', asset: 'rock_surface', saturation: 0.3, contrast: 0.9 },
  { id: 'cloth', asset: 'rough_linen', saturation: 0, contrast: 1.4 },
  { id: 'rock', asset: 'rock_boulder_dry', saturation: 0.6, contrast: 1 },
  { id: 'bark', asset: 'bark_brown_02', saturation: 0.6, contrast: 0.9 },
  { id: 'grass', asset: 'leafy_grass', saturation: 0.5, contrast: 0.8 },
  { id: 'gravel', asset: 'gravel_ground_01', saturation: 0.6, contrast: 1 },
];

type Files = Record<string, { '1k': Record<string, { url: string }> }>;

async function fetchMap(files: Files, map: string): Promise<Buffer | null> {
  const entry = files[map]?.['1k'];
  const url = (entry?.jpg ?? entry?.png)?.url;
  if (!url) return null;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const raw = (image: Buffer) =>
  sharp(image)
    .resize(SIZE, SIZE, { kernel: 'lanczos3' })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer();

/** 端でつながるように、ぐるりと回りこむ、ぼかし（大きなむらを取り出す）。 */
function wrapBlur(source: Float32Array, radius: number): Float32Array {
  let from = source;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 0],
    [0, 1],
  ] as const) {
    const to = new Float32Array(SIZE * SIZE);
    for (let line = 0; line < SIZE; line++) {
      let sum = 0;
      const at = (i: number) => {
        const k = (i + SIZE) % SIZE;
        return from[dx ? line * SIZE + k : k * SIZE + line]!;
      };
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < SIZE; i++) {
        to[dy ? i * SIZE + line : line * SIZE + i] = sum / (radius * 2 + 1);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
    from = to;
  }
  return from;
}

async function build(layer: (typeof layers)[number]) {
  const files = (await (
    await fetch(`https://api.polyhaven.com/files/${layer.asset}`)
  ).json()) as Files;
  const [diffuse, normal, rough, ao] = await Promise.all(
    ['Diffuse', 'nor_gl', 'Rough', 'AO'].map((map) => fetchMap(files, map)),
  );
  const [d, n, r, a] = await Promise.all([
    raw(diffuse!),
    raw(normal!),
    rough ? raw(rough) : null,
    ao ? raw(ao) : null,
  ]);
  const count = SIZE * SIZE;
  const luma = new Float32Array(count);
  for (let i = 0; i < count; i++)
    luma[i] = (d![i * 3]! * 0.3 + d![i * 3 + 1]! * 0.59 + d![i * 3 + 2]! * 0.11) / 255;
  const broad = wrapBlur(luma, 60);
  const mean = [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = 0; i < count; i++) sum += d![i * 3 + c]!;
    return sum / count / 255;
  });
  const color = Buffer.alloc(count * 3);
  const surface = Buffer.alloc(count * 3);
  for (let i = 0; i < count; i++) {
    // 大きなむらを7割消す（くり返しが目につかないように）。細かい所と、くぼみの影は残す。
    const flat =
      luma[i]! / (broad[i]! * 0.7 + (mean[0]! * 0.3 + mean[1]! * 0.59 + mean[2]! * 0.11) * 0.3);
    const shade = a ? 0.45 + 0.55 * (a[i * 3]! / 255) : 1;
    const level = 0.5 * Math.max(0, 1 + (flat - 1) * layer.contrast) * shade;
    for (let c = 0; c < 3; c++) {
      const hue =
        d![i * 3 + c]! /
        255 /
        mean[c]! /
        Math.max(0.05, luma[i]! / (mean[0]! * 0.3 + mean[1]! * 0.59 + mean[2]! * 0.11));
      const tint = 1 + (Math.min(1.8, hue) - 1) * layer.saturation;
      color[i * 3 + c] = Math.min(255, Math.round(level * tint * 255));
    }
    surface[i * 3] = n![i * 3]!;
    surface[i * 3 + 1] = n![i * 3 + 1]!;
    surface[i * 3 + 2] = r ? r[i * 3]! : 200;
  }
  return { color, surface };
}

mkdirSync(out, { recursive: true });
const built = await Promise.all(layers.map(build));
const strip = (parts: Buffer[]) =>
  sharp(Buffer.concat(parts), { raw: { width: SIZE, height: SIZE * parts.length, channels: 3 } });
const color = await strip(built.map((part) => part.color))
  .webp({ quality: 72, effort: 6 })
  .toBuffer();
const normal = await strip(built.map((part) => part.surface))
  .webp({ quality: 62, effort: 6, smartSubsample: true })
  .toBuffer();
await writeFile(`${out}surfaces-color.webp`, color);
await writeFile(`${out}surfaces-normal.webp`, normal);
console.log(`surfaces-color ${color.length >> 10}KB / surfaces-normal ${normal.length >> 10}KB`);
