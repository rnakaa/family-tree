import { describe, expect, it } from 'vitest';
import { GATHER, HOLD, looseness, SCATTER, type Shape, splat } from './lattice';

const grain = { x: 20, y: 5, v: 1, order: 0.5, h1: 0.4, h2: 0.5, h3: 0.1 };
const shape: Shape = { grains: [grain], sweep: 'down', x0: 0, y0: 0, width: 40, height: 10 };

function lightAt(t: number) {
  const light = new Float32Array(40 * 10);
  splat(shape, t, light, 40, 10, { data: new Float32Array(9), count: 0 });
  return light;
}

describe('灯りの粒', () => {
  it('ばらばらから始まり、そろって、またほどける', () => {
    expect(looseness(grain, 0)).toBe(1);
    expect(looseness(grain, GATHER)).toBe(0);
    expect(looseness(grain, GATHER + HOLD)).toBe(0);
    expect(looseness(grain, GATHER + HOLD + SCATTER)).toBe(1);
  });

  it('いちばん遅い粒も、そろう時刻には形に収まっている', () => {
    expect(looseness({ order: 1, h1: 1 }, GATHER)).toBeLessThan(0.001);
  });

  it('そろっているあいだは、決まった電球だけが光る', () => {
    const light = lightAt(GATHER + 1);
    expect(light[5 * 40 + 20]).toBeGreaterThan(0.5);
    expect(light.filter((v) => v > 0.001)).toHaveLength(1);
  });

  it('消えたあとは何も光らない', () => {
    expect(lightAt(GATHER + HOLD + SCATTER + 0.1).every((v) => v === 0)).toBe(true);
  });
});
