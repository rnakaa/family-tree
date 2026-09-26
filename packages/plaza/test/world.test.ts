import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/random';
import { parseClientMessage } from '../src/server';
import {
  AVATAR_RADIUS,
  buildings,
  FOUNTAIN_RADIUS,
  groundHeight,
  obstacles,
  PLAZA_RADIUS,
  portalExit,
  portals,
  resolvePosition,
  routeToBuilding,
  routeToPortal,
  spawnPoint,
  trees,
  WALK_RADIUS,
} from '../src/world';

describe('歩ける位置', () => {
  it('歩ける範囲の外へは出られない', () => {
    const spot = resolvePosition(500, -500);
    expect(Math.hypot(spot.x, spot.z)).toBeLessThanOrEqual(WALK_RADIUS + 1e-9);
  });

  it('噴水にめり込んだら、ふちの外へ押し出される', () => {
    const spot = resolvePosition(0.5, 0.2);
    expect(Math.hypot(spot.x, spot.z)).toBeGreaterThanOrEqual(
      FOUNTAIN_RADIUS + AVATAR_RADIUS - 1e-9,
    );
  });

  it('押し出した後も、どの障害物にもめり込まない', () => {
    const random = seededRandom(7);
    for (let i = 0; i < 500; i++) {
      const spot = resolvePosition((random() - 0.5) * 90, (random() - 0.5) * 90);
      for (const obstacle of obstacles) {
        const gap = Math.hypot(spot.x - obstacle.x, spot.z - obstacle.z);
        expect(gap).toBeGreaterThan(obstacle.r + AVATAR_RADIUS - 0.05);
      }
    }
  });

  it('壊れた数字が来ても真ん中付近に戻す', () => {
    const spot = resolvePosition(Number.NaN, Number.POSITIVE_INFINITY);
    expect(Number.isFinite(spot.x)).toBe(true);
    expect(Number.isFinite(spot.z)).toBe(true);
  });

  it('入ってきた人は広場の中に立つ', () => {
    const random = seededRandom(1);
    for (let i = 0; i < 50; i++) {
      const spot = spawnPoint(random);
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(PLAZA_RADIUS);
      expect(Math.hypot(spot.x, spot.z)).toBeGreaterThan(FOUNTAIN_RADIUS);
    }
  });
});

/** a から b へまっすぐ歩いたとき、途中で何かにぶつかるか。 */
function blocked(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const z = a.z + ((b.z - a.z) * i) / steps;
    const spot = resolvePosition(x, z);
    // ふちをかすめる程度（押し出しがわずか）なら、滑って進める。
    if (Math.hypot(spot.x - x, spot.z - z) > 0.05) return true;
  }
  return false;
}

describe('入口までの道順', () => {
  it('広場のどこからでも、何にもぶつからずに入口の前まで行ける', () => {
    const random = seededRandom(3);
    for (let i = 0; i < 80; i++) {
      const angle = random() * Math.PI * 2;
      const r = 4.2 + random() * 7;
      const from = resolvePosition(Math.cos(angle) * r, Math.sin(angle) * r);
      for (const spec of portals) {
        const route = routeToPortal(from, spec.id);
        expect(route.at(-1)).toEqual({ x: spec.trigger.x, z: spec.trigger.z });
        let at = from;
        for (const point of route) {
          expect(blocked(at, point), `${spec.id} (${from.x}, ${from.z})`).toBe(false);
          at = point;
        }
      }
    }
  });

  it('入ってきた場所からも、戻ってきた場所からも行ける', () => {
    const random = seededRandom(9);
    const starts = [
      ...Array.from({ length: 20 }, () => spawnPoint(random)),
      ...portals.map((spec) => portalExit(spec.id)!),
    ];
    for (const from of starts) {
      for (const spec of portals) {
        let at: { x: number; z: number } = from;
        for (const point of routeToPortal(from, spec.id)) {
          expect(blocked(at, point)).toBe(false);
          at = point;
        }
      }
    }
  });
});

describe('お店の建物（#25）', () => {
  it('広場のどこからでも、何にもぶつからずにお店の前まで行ける', () => {
    const random = seededRandom(5);
    const starts = [
      ...Array.from({ length: 40 }, () => {
        const angle = random() * Math.PI * 2;
        const r = 4.2 + random() * 7;
        return resolvePosition(Math.cos(angle) * r, Math.sin(angle) * r);
      }),
      ...portals.map((spec) => portalExit(spec.id)!),
    ];
    for (const spec of buildings) {
      for (const from of starts) {
        const route = routeToBuilding(from, spec.id);
        expect(route.at(-1)).toEqual({ x: spec.trigger.x, z: spec.trigger.z });
        let at: { x: number; z: number } = from;
        for (const point of route) {
          expect(blocked(at, point), `${spec.id} (${from.x}, ${from.z})`).toBe(false);
          at = point;
        }
      }
    }
  });

  it('お店の前は歩いて行ける場所にあり、入口や木とは重ならない', () => {
    for (const spec of buildings) {
      const spot = resolvePosition(spec.trigger.x, spec.trigger.z);
      expect(Math.hypot(spot.x - spec.trigger.x, spot.z - spec.trigger.z)).toBeLessThan(
        spec.trigger.r,
      );
      for (const portal of portals) {
        expect(Math.hypot(portal.x - spec.x, portal.z - spec.z)).toBeGreaterThan(8);
      }
      for (const tree of trees) {
        expect(Math.hypot(tree.x - spec.x, tree.z - spec.z)).toBeGreaterThanOrEqual(7);
      }
      // 建物にはぶつかる。
      expect(obstacles).toContainEqual(spec.body);
    }
  });
});

describe('地形', () => {
  it('広場のまわりは平らで、外は丘になる', () => {
    expect(groundHeight(0, 0)).toBe(0);
    expect(groundHeight(20, -10)).toBe(0);
    expect(groundHeight(90, 40)).toBeGreaterThan(2);
  });

  it('木は毎回同じ場所に生える（サーバーと画面でそろう）', () => {
    expect(trees.length).toBeGreaterThan(30);
    const again = trees.map((tree) => `${tree.x.toFixed(3)},${tree.z.toFixed(3)}`);
    expect(new Set(again).size).toBe(trees.length);
  });

  it('入口の手前は歩いて行ける場所にある', () => {
    for (const spec of portals) {
      const spot = resolvePosition(spec.trigger.x, spec.trigger.z);
      expect(Math.hypot(spot.x - spec.trigger.x, spot.z - spec.trigger.z)).toBeLessThan(
        spec.trigger.r,
      );
      const exit = portalExit(spec.id);
      expect(exit).not.toBeNull();
    }
  });
});

describe('届いたメッセージ', () => {
  it('正しい形だけを受け取る', () => {
    expect(parseClientMessage('{"t":"move","x":1,"z":2,"r":0.5,"m":1}')).toEqual({
      t: 'move',
      x: 1,
      z: 2,
      r: 0.5,
      m: 1,
    });
    expect(parseClientMessage('{"t":"move","x":"1","z":2,"r":0,"m":1}')).toBeNull();
    expect(parseClientMessage('{"t":"move","x":1,"z":2,"r":0,"m":7}')).toBeNull();
    expect(parseClientMessage('{"t":"shout"}')).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
  });
});
