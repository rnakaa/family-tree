import { describe, expect, it } from 'vitest';
import { PaceMeter, paces } from './pace';

const run = (meter: PaceMeter, dt: number, seconds: number) => {
  let asked = 0;
  for (let t = 0; t < seconds; t += dt) if (meter.add(dt)) asked++;
  return asked;
};

describe('PaceMeter', () => {
  it('なめらかなら、軽くしない', () => {
    expect(run(new PaceMeter(), 1 / 60, 20)).toBe(0);
  });

  it('遅いこまが2秒続いたら、1度だけ頼む', () => {
    expect(run(new PaceMeter(), 1 / 20, 2.2)).toBe(1);
  });

  it('長い引っかかりは、数えない', () => {
    const meter = new PaceMeter();
    for (let i = 0; i < 100; i++) expect(meter.add(i % 10 === 0 ? 1.5 : 1 / 60)).toBe(false);
  });

  it('段が進むほど、軽くなる', () => {
    for (let i = 1; i < paces.length; i++) {
      expect(paces[i]!.dpr).toBeLessThan(paces[i - 1]!.dpr);
      expect(paces[i]!.grass).toBeLessThan(paces[i - 1]!.grass);
      expect(paces[i]!.shadowEvery).toBeGreaterThan(paces[i - 1]!.shadowEvery);
    }
  });
});
