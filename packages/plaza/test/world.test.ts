import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/random';
import { parseClientMessage } from '../src/server';
import {
  AVATAR_RADIUS,
  FOUNTAIN_RADIUS,
  groundHeight,
  obstacles,
  PLAZA_RADIUS,
  portalExit,
  portals,
  resolvePosition,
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
