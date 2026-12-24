import { describe, expect, it } from 'vitest';
import { cpuRatio } from './quality';

describe('GPU のない端末の細かさ', () => {
  it('スマホの大きさなら、そのまま描く', () => {
    expect(cpuRatio(390, 844)).toBe(1);
  });
  it('大きな画面ほど粗くする。半分より粗くはしない', () => {
    expect(cpuRatio(1280, 820)).toBeCloseTo(0.617, 2);
    expect(cpuRatio(3840, 2160)).toBe(0.5);
  });
});
