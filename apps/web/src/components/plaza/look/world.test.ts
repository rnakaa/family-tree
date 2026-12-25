import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { benches, buildings, lamps, portals, trees } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { layers } from './layers';
import { readHeader } from './world';

const path = join(process.cwd(), 'src/components/plaza/assets/world.bin');
const { header, body } = readHeader(new Uint8Array(gunzipSync(readFileSync(path))));

// 落ちたら：pnpm --filter @family-tree/web assets:world で、形を作り直す。
describe('ひろばの形（world.bin）', () => {
  it('入口と建物が、いまの地形と同じ場所にある', () => {
    expect(header.layout).toEqual(
      [...portals, ...buildings].map((spec) => [
        spec.id,
        Math.round(spec.x * 100),
        Math.round(spec.z * 100),
      ]),
    );
    expect(header.counts).toEqual({
      benches: benches.length,
      lamps: lamps.length,
      trees: trees.length,
    });
  });

  it('どの入口と建物にも、看板がある', () => {
    const signs = new Set(header.signs.map((sign) => sign.id));
    for (const spec of [...portals, ...buildings]) expect(signs, spec.id).toContain(spec.id);
  });

  it('中身の並びが、ファイルの長さに収まり、頂点の数がそろっている', () => {
    for (const part of header.parts) {
      const vertices = part.position[1] / 4;
      expect(part.normal[1]).toBe(vertices * 4);
      expect(part.uv[1]).toBe(vertices * 2);
      expect(part.surface[1]).toBe(vertices * 4);
      expect(part.coarse).toBeLessThanOrEqual(part.index[1]);
      expect(part.index[0] + part.index[1] * 4).toBeLessThanOrEqual(body.length);
    }
    expect(layers).toHaveLength(10);
  });
});
