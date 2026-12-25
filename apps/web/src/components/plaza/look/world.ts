import * as THREE from 'three';
import colorUrl from '../assets/surfaces-color.webp?url';
import normalUrl from '../assets/surfaces-normal.webp?url';
import worldUrl from '../assets/world.bin?url';
import { layers } from './layers';

/**
 * ひろばの建物・小物の形と、質感の絵を読む。
 * 形は scripts/plaza-assets/build.ts が作る（gzip した、見出しと頂点）。
 */

type Slice = [offset: number, length: number];

interface PartHeader {
  name: string;
  pivot: number[];
  extent: number;
  coarse: number;
  position: Slice;
  normal: Slice;
  uv: Slice;
  color: Slice;
  surface: Slice;
  index: Slice;
}

export interface WorldHeader {
  layout: [string, number, number][];
  counts: { benches: number; lamps: number; trees: number };
  parts: PartHeader[];
  signs: { id: string; matrix: number[]; width: number }[];
  mask: { size: number; span: number; data: Slice };
  light: { size: number; span: number; data: Slice };
  /** 灯りのある所：x, y, z, 強さ, 炎なら1。 */
  glows: number[][];
}

export interface WorldPart {
  name: string;
  geometry: THREE.BufferGeometry;
  /** 置き場所（扉なら、ちょうつがいの位置）。 */
  pivot: THREE.Matrix4;
  /** 形は -1〜1 に縮めてあるので、描くときにこの倍率をかける。 */
  extent: number;
  /** 細かい部品を除いた、添え字の数（影は、これだけで描く）。 */
  coarse: number;
}

export interface WorldAssets {
  parts: Map<string, WorldPart>;
  signs: Map<string, { matrix: THREE.Matrix4; width: number }>;
  /** 地面の下絵（赤＝道、緑＝草、青＝陰り）と、灯りの地図。±span m をおおう。 */
  mask: THREE.DataTexture;
  light: THREE.DataTexture;
  span: number;
  /** 灯りのある所：x, y, z, 強さ, 炎なら1。 */
  glows: number[][];
  colors: THREE.DataArrayTexture;
  /** 軽い画質では読まない。 */
  normals: THREE.DataArrayTexture | null;
}

type Numbers = Uint8Array | Int8Array | Int16Array | Uint32Array;

/** 成分ごと・桁ごとに分けた、となりとの差の列を、元に戻す。 */
function unpack<T extends Numbers>(
  source: Uint8Array,
  [offset, length]: Slice,
  parts: number,
  out: T,
): T {
  const width = out.BYTES_PER_ELEMENT;
  const count = length / parts;
  for (let c = 0; c < parts; c++) {
    let last = 0;
    const base = offset + c * width * count;
    for (let i = 0; i < count; i++) {
      let packed = source[base + i]!;
      for (let b = 1, unit = 256; b < width; b++, unit *= 256)
        packed += source[base + b * count + i]! * unit;
      last += packed & 1 ? -(packed + 1) / 2 : packed / 2;
      // 型の幅からあふれた分は、書くときに落ちる。
      out[i * parts + c] = last;
    }
  }
  return out;
}

async function inflate(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // 途中のサーバーが gzip を解いて渡してくることもある。
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function readHeader(bytes: Uint8Array): { header: WorldHeader; body: Uint8Array } {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as WorldHeader;
  return { header, body: bytes.subarray(4 + length) };
}

function readPart(body: Uint8Array, part: PartHeader, fine: boolean): WorldPart {
  const geometry = new THREE.BufferGeometry();
  const position = unpack(body, part.position, 4, new Int16Array(part.position[1]));
  const normal = unpack(body, part.normal, 4, new Int8Array(part.normal[1]));
  const uv = unpack(body, part.uv, 2, new Int16Array(part.uv[1]));
  const color = unpack(body, part.color, 4, new Uint8Array(part.color[1]));
  const surface = unpack(body, part.surface, 4, new Uint8Array(part.surface[1]));
  geometry.setAttribute(
    'position',
    new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(position, 4), 3, 0, true),
  );
  const normals = new THREE.InterleavedBuffer(normal, 4);
  geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(normals, 3, 0, true));
  // 真上があいているか（雪が積もる所）。
  geometry.setAttribute('aSky', new THREE.InterleavedBufferAttribute(normals, 1, 3, true));
  geometry.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(color, 4, true));
  geometry.setAttribute('aSurface', new THREE.BufferAttribute(surface, 4, true));
  const index = unpack(body, part.index, 1, new Uint32Array(part.index[1]));
  const used = fine ? index : index.slice(0, part.coarse);
  const vertices = part.position[1] / 4;
  geometry.setIndex(new THREE.BufferAttribute(vertices < 65536 ? new Uint16Array(used) : used, 1));
  geometry.computeBoundingSphere();
  return {
    name: part.name,
    geometry,
    pivot: new THREE.Matrix4().fromArray(part.pivot),
    extent: part.extent,
    coarse: part.coarse,
  };
}

/** 縦に並べた10枚の絵を、配列テクスチャにする。 */
async function readLayers(url: string, light: boolean): Promise<THREE.DataArrayTexture> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const size = image.naturalWidth;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, size, image.naturalHeight);
  const texture = new THREE.DataArrayTexture(
    new Uint8Array(data.buffer),
    size,
    size,
    layers.length,
  );
  texture.format = THREE.RGBAFormat;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // GPU のない端末では、絵を読む手間がそのまま1こまの長さになる。
  texture.minFilter = light ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = light ? 1 : 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 質感の絵を、描き始める前に1枚ずつ GPU へ送る（まとめて送ると、最初の1こまで画面が長く止まる）。
 * 途中で texture の設定（generateMipmaps など）を変えると、three.js が入れ物を作り直し、送った絵が消える。
 */
export async function sendLayers(
  gl: THREE.WebGLRenderer,
  { colors, normals }: Pick<WorldAssets, 'colors' | 'normals'>,
  alive: () => boolean,
): Promise<void> {
  for (const texture of [colors, normals]) {
    if (!texture) continue;
    const { depth } = texture.image;
    for (let i = 0; i < depth; i++) {
      if (!alive()) return;
      texture.addLayerUpdate(i);
      texture.needsUpdate = true;
      gl.initTexture(texture);
      await new Promise((done) => setTimeout(done));
    }
  }
}

function plane(data: Uint8Array, size: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

async function load(light: boolean): Promise<WorldAssets> {
  const [bytes, colors, normals] = await Promise.all([
    inflate(worldUrl),
    readLayers(colorUrl, light),
    light ? null : readLayers(normalUrl, light),
  ]);
  const { header, body } = readHeader(bytes);
  return {
    parts: new Map(header.parts.map((part) => [part.name, readPart(body, part, !light)])),
    signs: new Map(
      header.signs.map((sign) => [
        sign.id,
        { matrix: new THREE.Matrix4().fromArray(sign.matrix), width: sign.width },
      ]),
    ),
    mask: plane(
      unpack(body, header.mask.data, 4, new Uint8Array(header.mask.data[1])),
      header.mask.size,
    ),
    light: plane(
      unpack(body, header.light.data, 4, new Uint8Array(header.light.data[1])),
      header.light.size,
    ),
    span: header.mask.span,
    glows: header.glows,
    colors,
    normals,
  };
}

const cache = new Map<boolean, Promise<WorldAssets>>();

/** 一度読んだら、ひろばを出入りしても使い回す。読めなかったときは、次に入ったときに読み直す。 */
export function loadWorld(light: boolean): Promise<WorldAssets> {
  let promise = cache.get(light);
  if (!promise) {
    promise = load(light);
    promise.catch(() => cache.delete(light));
    cache.set(light, promise);
  }
  return promise;
}
