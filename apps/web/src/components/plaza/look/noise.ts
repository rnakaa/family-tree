import * as THREE from 'three';

const SIZE = 256;
let texture: THREE.DataTexture | null = null;

/** つなぎ目のない乱れの絵（赤：大きなむら、緑：こまかいむら、青：別の大きなむら）。雲・草むら・水に使う。 */
export function noiseTexture(): THREE.DataTexture {
  if (texture) return texture;
  const field = (cells: number, seed: number): Float32Array => {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) {
      const s = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453;
      lattice[i] = s - Math.floor(s);
    }
    const out = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const v = (y / SIZE) * cells;
      const y0 = Math.floor(v);
      const fy = (v - y0) ** 2 * (3 - 2 * (v - y0));
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * cells;
        const x0 = Math.floor(u);
        const fx = (u - x0) ** 2 * (3 - 2 * (u - x0));
        const at = (i: number, j: number) => lattice[(j % cells) * cells + (i % cells)]!;
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
        out[y * SIZE + x] = top + (bottom - top) * fy;
      }
    }
    return out;
  };
  const stack = (cells: number, octaves: number, seed: number): Float32Array => {
    const out = new Float32Array(SIZE * SIZE);
    let weight = 0.5;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      const layer = field(cells * 2 ** o, seed + o * 17);
      for (let i = 0; i < out.length; i++) out[i]! += layer[i]! * weight;
      total += weight;
      weight *= 0.52;
    }
    for (let i = 0; i < out.length; i++) out[i]! /= total;
    return out;
  };
  const [large, small, other] = [stack(4, 6, 1), stack(24, 3, 5), stack(5, 5, 9)];
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = large![i]! * 255;
    data[i * 4 + 1] = small![i]! * 255;
    data[i * 4 + 2] = other![i]! * 255;
    data[i * 4 + 3] = 255;
  }
  texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
