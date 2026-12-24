import { describe, expect, it } from 'vitest';
import { nextPace, PaceMeter, type PaceState, paces, pixelRatio, START } from './pace';

const run = (meter: PaceMeter, dt: number, seconds: number) => {
  const verdicts: string[] = [];
  for (let t = 0; t < seconds; t += dt) {
    const verdict = meter.add(dt);
    if (verdict) verdicts.push(verdict);
  }
  return verdicts;
};

describe('PaceMeter', () => {
  it('なめらかなら、軽くしない', () => {
    expect(new Set(run(new PaceMeter(), 1 / 60, 20))).toEqual(new Set(['smooth']));
  });

  it('遅いこまが2秒続いたら、1度だけ頼む', () => {
    expect(run(new PaceMeter(), 1 / 20, 2.2)).toEqual(['slow']);
  });

  it('どちらともいえない速さでは、何もしない', () => {
    expect(run(new PaceMeter(), 1 / 48, 10)).toEqual([]);
  });

  it('長い引っかかりは、数えない', () => {
    const meter = new PaceMeter();
    for (let i = 0; i < 100; i++) expect(meter.add(i % 10 === 0 ? 1.5 : 1 / 60)).toBeNull();
  });
});

describe('段の上げ下げ', () => {
  const start: PaceState = { step: START, best: 0 };

  it('始めの段より下は、進むほど軽くなる', () => {
    for (let i = START + 1; i < paces.length; i++) {
      expect(paces[i]!.scale).toBeLessThan(paces[i - 1]!.scale);
      expect(paces[i]!.grass).toBeLessThan(paces[i - 1]!.grass);
      expect(paces[i]!.shadowEvery).toBeGreaterThan(paces[i - 1]!.shadowEvery);
    }
  });

  it('余裕があれば、いちばん細かい段まで上がって止まる', () => {
    let state = start;
    for (let i = 0; i < 10; i++) state = nextPace(state, 'smooth');
    expect(state.step).toBe(0);
  });

  it('遅くて下げたら、なめらかになっても、もう上げない', () => {
    let state = nextPace(start, 'smooth');
    state = nextPace(state, 'slow');
    expect(state.step).toBe(START);
    expect(nextPace(state, 'smooth').step).toBe(START);
  });

  it('大きな画面は控えめに始まり、フルHDまでの画面は、始めから端末の細かさで描く', () => {
    expect(pixelRatio(paces[START]!, 1920, 1080, 1)).toBe(1);
    expect(pixelRatio(paces[START]!, 412, 915, 1.5)).toBe(1.5);
    expect(pixelRatio(paces[START]!, 3360, 1890, 1)).toBeLessThan(0.6);
    expect(pixelRatio(paces[0]!, 3360, 1890, 1)).toBe(1);
  });
});
