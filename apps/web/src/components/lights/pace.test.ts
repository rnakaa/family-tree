import { describe, expect, it } from 'vitest';
import { createPace, PACE } from './pace';

const run = (pace: ReturnType<typeof createPace>, passed: number, count: number, hidden = false) =>
  Array.from({ length: count }, () => pace.frame(passed, hidden)).filter((v) => v !== 'fine');

describe('描くのが追いつくかの見張り', () => {
  it('遅いコマが続いたら、まず粗くし、それでも遅ければ止める', () => {
    expect(run(createPace(), 120, 20)).toEqual(['lighten', 'stop']);
  });

  it('ほかの窓に隠れて間引かれたコマと、わざと30コマに落としたコマは、遅いと数えない', () => {
    const pace = createPace();
    expect(run(pace, 1000, 60)).toEqual([]);
    expect(run(pace, 120, 60, true)).toEqual([]);
    expect(run(pace, 1000 / 30 + 2, 600)).toEqual([]);
    // 間引きをはさむと、その前の遅いコマも数え直しになる。
    run(pace, 120, PACE.lighten - 1);
    run(pace, 1000, 1);
    expect(run(pace, 120, PACE.lighten - 1)).toEqual([]);
  });

  it('止めたあとも見直し、足りていれば戻す。間は、だんだん延びる', () => {
    const pace = createPace();
    expect(pace.stopped()).toBe(PACE.retry);
    const probe = (passed: number) =>
      Array.from({ length: PACE.probe }, () => pace.probe(passed, false)).at(-1);
    expect(probe(120)).toBe(false);
    expect(probe(17)).toBe(true);
    expect(probe(1000)).toBe(null);
    expect(pace.stopped()).toBe(PACE.retry * 3);
    for (let i = 0; i < 10; i++) pace.stopped();
    expect(pace.stopped()).toBe(PACE.retryMax);
  });
});
