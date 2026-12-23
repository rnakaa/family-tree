import { describe, expect, it } from 'vitest';
import { countryAt, type NightWorld } from './night-globe';

// 36×18 の小さな世界。経度 130〜150・緯度 30〜40 だけが 7 番の国。
const width = 36;
const height = 18;
const ids = new Uint8Array(width * height);
ids[5 * width + 31] = 7;
ids[5 * width + 32] = 7;
const world = { ids, width, height } as unknown as NightWorld;

describe('その場所の国を、焼いておいた世界の絵から調べる', () => {
  it('陸の上なら、その国の番号', () => {
    expect(countryAt(world, [135, 35])).toBe(7);
  });

  it('海辺で絵の上では海に落ちても、すぐ近くの国を返す', () => {
    expect(countryAt(world, [155, 35])).toBe(7);
  });

  it('遠い海の上なら 0、地図の端でもはみ出さない', () => {
    expect(countryAt(world, [0, 0])).toBe(0);
    expect(countryAt(world, [180, 90])).toBe(0);
    expect(countryAt(world, [-180, -90])).toBe(0);
  });
});
