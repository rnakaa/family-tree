import { describe, expect, it } from 'vitest';
import { sparkAt, sparksOf, yardOf } from './yule';

describe('ツリーとプレゼントの箱', () => {
  it('どの大きさでも、箱は木の枠の中に、左右対称に収まる', () => {
    for (let height = 40; height <= 80; height++) {
      const { width, gift } = yardOf(height);
      expect(Number.isInteger(gift.x)).toBe(true);
      expect(gift.x * 2 + gift.width).toBe(width);
      expect(gift.y + gift.height).toBe(height);
      expect(gift.y).toBeGreaterThan(height * 0.55);
    }
  });

  it('あふれた光は、箱の口から出て、上へ上がり、行き先に着く', () => {
    const mouth = { x: 500, y: 600, width: 200 };
    const goal = { x: 100, y: 200 };
    for (const spark of sparksOf(60)) {
      const from = sparkAt(spark, 0, mouth, goal);
      expect(Math.abs(from.x - mouth.x)).toBeLessThanOrEqual(mouth.width / 2);
      expect(from.y).toBe(mouth.y);
      const to = sparkAt(spark, 1, mouth, goal);
      expect(to.x).toBeCloseTo(goal.x);
      expect(to.y).toBeCloseTo(goal.y);
      expect(sparkAt(spark, 0.3, mouth, goal).y).toBeLessThan(mouth.y);
    }
  });
});
