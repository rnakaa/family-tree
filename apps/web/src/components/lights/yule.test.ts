import { describe, expect, it } from 'vitest';
import { GRAIN, type Shape } from './lattice';
import { DEEP, firShape, sparkAt, sparksOf, trimShape, yardOf } from './yule';

const dotsOf = (shape: Shape) =>
  Array.from({ length: shape.count }, (_, i) => {
    const [x, y, z] = shape.grains.subarray(i * GRAIN, i * GRAIN + 3);
    return { x: x!, y: y!, light: z! % 2 };
  });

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

  it('行き先が左に片寄っていても、吹き上がる光は、左右へ同じくらい広がる', () => {
    const mouth = { x: 500, y: 600, width: 200 };
    const sparks = sparksOf(460);
    for (const k of [0.2, 0.35, 0.5]) {
      const mean =
        sparks.reduce((sum, spark) => sum + sparkAt(spark, k, mouth, { x: 0, y: 200 }).x, 0) /
        sparks.length;
      expect(Math.abs(mean - mouth.x)).toBeLessThan(mouth.width * 0.12);
    }
  });

  it.each([44, 60, 76])(
    '木は、先がとがり、黒い穴がなく、左右がそろいすぎない（高さ %i）',
    (height) => {
      const yard = yardOf(height);
      const fir = dotsOf(firShape(yard, false));
      const at = new Set(fir.map(({ x, y }) => `${x},${y}`));
      const top = Math.min(...fir.map(({ y }) => y));
      expect(fir.filter(({ y }) => y === top).length).toBeLessThanOrEqual(2);
      expect(Math.min(...fir.map(({ light }) => light))).toBeGreaterThanOrEqual(DEEP - 1e-6);
      const mirrored = fir.filter(({ x, y }) => at.has(`${yard.width - 1 - x},${y}`)).length;
      expect(mirrored / fir.length).toBeLessThan(0.985);
    },
  );

  it('飾りと枝は、同じ目に重ならない', () => {
    const yard = yardOf(76);
    const fir = new Set(dotsOf(firShape(yard)).map(({ x, y }) => `${x},${y}`));
    expect(dotsOf(trimShape(yard)).filter(({ x, y }) => fir.has(`${x},${y}`))).toEqual([]);
  });
});
