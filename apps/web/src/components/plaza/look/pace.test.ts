import { describe, expect, it } from 'vitest';
import { firstPace, nextPace, PaceMeter, paces, pixelRatio, START } from './pace';

const run = (meter: PaceMeter, dt: number, seconds: number, raised = false) => {
  const verdicts: string[] = [];
  for (let t = 0; t < seconds; t += dt) {
    const verdict = meter.add(dt, raised);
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

  it('なめらかな間が6秒続いて、はじめて上げてよいとする', () => {
    expect(run(new PaceMeter(), 1 / 60, 5.8)).toEqual([]);
    expect(run(new PaceMeter(), 1 / 60, 6.2)).toEqual(['smooth']);
    // 60こまに少し届かない（余裕がない）ときは、上げない。
    expect(run(new PaceMeter(), 1 / 57, 20)).toEqual([]);
  });

  it('細かくしたあとは、55こまを切ったら1秒で戻す', () => {
    expect(run(new PaceMeter(), 1 / 47, 1.1, true)).toEqual(['slow']);
    expect(run(new PaceMeter(), 1 / 54, 1.1, true)).toEqual(['slow']);
    expect(run(new PaceMeter(), 1 / 57, 10, true)).toEqual([]);
    // 1度きりの引っかかりでは、戻さない。
    const meter = new PaceMeter();
    for (let i = 0; i < 300; i++) expect(meter.add(i === 30 ? 0.2 : 1 / 60, true)).toBeNull();
  });

  it('長い引っかかりは、数えない', () => {
    const meter = new PaceMeter();
    for (let i = 0; i < 100; i++) expect(meter.add(i % 10 === 0 ? 1.5 : 1 / 60)).toBeNull();
  });
});

describe('段の上げ下げ', () => {
  it('始めの段より下は、進むほど軽くなる', () => {
    for (let i = START + 1; i < paces.length; i++) {
      expect(paces[i]!.scale).toBeLessThan(paces[i - 1]!.scale);
      expect(paces[i]!.grass).toBeLessThan(paces[i - 1]!.grass);
      expect(paces[i]!.shadowEvery).toBeGreaterThan(paces[i - 1]!.shadowEvery);
    }
  });

  it('余裕があれば、いちばん細かい段まで上がって止まる', () => {
    let state = firstPace;
    for (let i = 0; i < 10; i++) state = nextPace(state, 'smooth', i * 6);
    expect(state.step).toBe(0);
  });

  it('細かくして遅くなったら戻し、しばらく試さない。戻すたびに、待つ時間をのばす', () => {
    let state = nextPace(nextPace(firstPace, 'smooth', 10), 'slow', 12);
    expect(state.step).toBe(START);
    expect(nextPace(state, 'smooth', 60).step).toBe(START);
    state = nextPace(state, 'smooth', 73);
    expect(state.step).toBe(START - 1);
    state = nextPace(state, 'slow', 75);
    expect(nextPace(state, 'smooth', 240).step).toBe(START);
    expect(nextPace(state, 'smooth', 256).step).toBe(START - 1);
  });

  it('始めの段でも遅くて軽くしたら、なめらかになっても、もう上げない', () => {
    const state = nextPace(firstPace, 'slow', 5);
    expect(state.step).toBe(START + 1);
    expect(nextPace(state, 'smooth', 9999).step).toBe(START + 1);
  });

  it('大きな画面は控えめに始まり、フルHDまでの画面は、始めから端末の細かさで描く', () => {
    expect(pixelRatio(paces[START]!, 1920, 1080, 1)).toBe(1);
    expect(pixelRatio(paces[START]!, 412, 915, 1.5)).toBe(1.5);
    expect(pixelRatio(paces[START]!, 3360, 1890, 1)).toBeLessThan(0.6);
    expect(pixelRatio(paces[0]!, 3360, 1890, 1)).toBe(1);
  });
});
