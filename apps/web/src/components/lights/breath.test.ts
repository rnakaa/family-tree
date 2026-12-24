import { describe, expect, it } from 'vitest';
import { BREATH, glowOf, riseAt, swayOf } from './breath';
import { hash } from './lattice';

/** 80×25 の並びの点。乱数の作り方は、扉の絵と同じ。 */
const WIDE = 80;
const dots = Array.from({ length: WIDE * 25 }, (_, i) => {
  const seed = Math.floor(i / WIDE) * 512 + (i % WIDE);
  return [hash(seed), hash(seed + 0.37), hash(seed + 0.71)] as const;
});
const glows = (t: number, thin = false) => dots.map(([a, b, c]) => glowOf(a, b, c, thin, t));

/** 2つの並びの、似かた（1 は同じ動き、0 は関係なし）。 */
function likeness(a: number[], b: number[]): number {
  const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  const sum = (of: (i: number) => number) => a.reduce((total, _, i) => total + of(i), 0);
  const both = sum((i) => (a[i]! - ma) * (b[i]! - mb));
  return both / Math.sqrt(sum((i) => (a[i]! - ma) ** 2) * sum((i) => (b[i]! - mb) ** 2));
}

describe('灯りのゆらぎ', () => {
  it('決めた割合の点は、ずっと灯ったまま', () => {
    const times = Array.from({ length: 30 }, (_, i) => i * 0.7);
    const still = dots.filter(([a, b, c]) => times.every((t) => glowOf(a, b, c, false, t) === 1));
    expect(Math.abs(still.length / dots.length - BREATH.steady)).toBeLessThan(0.04);
  });

  it('暗さも明るさも点ごとに違い、決めた範囲に収まる。細い線の点は暗くしすぎない', () => {
    for (let t = 0; t < 20; t += 0.5) {
      const glow = glows(t);
      expect(Math.min(...glow)).toBeGreaterThanOrEqual(BREATH.dim[0]);
      expect(Math.max(...glow)).toBeLessThanOrEqual(BREATH.bright[1]);
      expect(Math.min(...glows(t, true))).toBeGreaterThanOrEqual(BREATH.thin);
    }
    const lowest = dots
      .filter(([a]) => a >= BREATH.steady)
      .map(([a, b, c]) =>
        Math.min(...Array.from({ length: 100 }, (_, i) => glowOf(a, b, c, false, i * 0.1))),
      );
    expect(lowest.filter((low) => low < 0.62).length / lowest.length).toBeGreaterThan(0.1);
    expect(lowest.filter((low) => low > 0.8).length / lowest.length).toBeGreaterThan(0.1);
  });

  it('となりの点と、明滅も漂いもそろわない（波に見えない）。全体の明るさも揺れない', () => {
    const means: number[] = [];
    for (let t = 0; t < 30; t += 1.3) {
      const glow = glows(t);
      const sway = dots.map(([a, b, c]) => swayOf(a, b, c, false, t));
      for (const values of [glow, sway])
        for (const step of [1, WIDE])
          expect(Math.abs(likeness(values.slice(step), values.slice(0, -step)))).toBeLessThan(0.1);
      means.push(glow.reduce((sum, value) => sum + value, 0) / glow.length);
    }
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.05);
  });

  it('ちかちかしない（1コマの変わり方は、ごくわずか）', () => {
    for (let t = 0; t < 10; t += 1.7) {
      const next = glows(t + 1 / 60);
      const steps = glows(t).map((glow, i) => Math.abs(next[i]! - glow));
      expect(Math.max(...steps)).toBeLessThan(0.02);
    }
  });

  it('暗くなりすぎず、漂ってもとなりの点とくっつかない', () => {
    expect(BREATH.dim[0]).toBeGreaterThanOrEqual(0.5);
    // 点の直径は 0.6 目（lattice-gl.ts）。両どなりが寄りあっても、間が残る。
    expect(0.6 + BREATH.sway * 2).toBeLessThan(1);
  });

  it('そろった瞬間はゆらがず、少しずつ満ちる', () => {
    expect(riseAt(0)).toBe(0);
    expect(riseAt(0.1)).toBeLessThan(0.01);
    expect(riseAt(BREATH.rise)).toBe(1);
  });
});
