import { describe, expect, it } from 'vitest';
import { GRAIN } from './lattice';
import { DARKEST, oakShape } from './oak';

const dotsOf = (across: number, down: number) => {
  const shape = oakShape(across, down);
  const dots = Array.from({ length: shape.count }, (_, i) => {
    const [x, y, z, order] = shape.grains.subarray(i * GRAIN, i * GRAIN + 4);
    return { x: x!, y: y!, light: z! % 2, order: order! };
  });
  return { shape, dots };
};

describe('大きな木', () => {
  it('いつも同じ形で、左右はそろっていない', () => {
    const { shape, dots } = dotsOf(112, 76);
    expect(oakShape(112, 76).grains).toEqual(shape.grains);
    const lit = new Set(dots.map(({ x, y }) => `${x},${y}`));
    const mirrored = dots.filter(({ x, y }) => lit.has(`${shape.width - 1 - x},${y}`));
    expect(mirrored.length / dots.length).toBeLessThan(0.95);
  });

  it.each([
    [112, 76],
    [100, 46],
  ])('枝ぶりは幹よりずっと広く、根も左右へ広がる（%i×%i）', (across, down) => {
    const { shape, dots } = dotsOf(across, down);
    const wide = (from: number, to: number) => {
      const row = dots.filter(({ y }) => y >= from * shape.height && y < to * shape.height);
      return Math.max(...row.map(({ x }) => x)) - Math.min(...row.map(({ x }) => x));
    };
    const trunk = wide(0.55, 0.62);
    expect(wide(0.2, 0.4)).toBeGreaterThan(trunk * 5);
    expect(wide(0.75, 1)).toBeGreaterThan(trunk * 4);
    expect(shape.width).toBeLessThanOrEqual(across);
    expect(shape.height).toBeLessThanOrEqual(down);
  });

  it('暗すぎる点がなく、根もとがいちばん明るい', () => {
    const { shape, dots } = dotsOf(112, 76);
    expect(Math.min(...dots.map(({ light }) => light))).toBeGreaterThanOrEqual(DARKEST - 1e-6);
    const mean = (list: typeof dots) =>
      list.reduce((sum, { light }) => sum + light, 0) / list.length;
    const collar = dots.filter(({ y }) => Math.abs(y / shape.height - 0.7) < 0.03);
    expect(mean(collar)).toBeGreaterThan(mean(dots) * 1.2);
  });

  it('根の先から、幹、葉の先へと、順に灯る', () => {
    const { shape, dots } = dotsOf(112, 76);
    const mean = (from: number, to: number) => {
      const list = dots.filter(({ y }) => y >= from * shape.height && y < to * shape.height);
      return list.reduce((sum, { order }) => sum + order, 0) / list.length;
    };
    expect(mean(0.85, 1)).toBeLessThan(mean(0.55, 0.65));
    expect(mean(0.55, 0.65)).toBeLessThan(mean(0.1, 0.3));
  });
});
