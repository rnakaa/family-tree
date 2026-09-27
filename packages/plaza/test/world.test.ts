import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/random';
import { parseClientMessage } from '../src/server';
import {
  AVATAR_RADIUS,
  benches,
  buildings,
  FOUNTAIN_RADIUS,
  groundHeight,
  nearestSeat,
  obstacleGap,
  obstacles,
  PLAZA_RADIUS,
  portalExit,
  portals,
  resolvePosition,
  routeToBuilding,
  routeToFountain,
  routeToPortal,
  routeToSeat,
  SEAT_REACH,
  SEATS_PER_BENCH,
  sameSeat,
  seatSpot,
  seats,
  spawnPoint,
  standSpot,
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
        expect(obstacleGap(obstacle, spot)).toBeGreaterThan(AVATAR_RADIUS - 0.05);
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

describe('ベンチの席（#39）', () => {
  it('ベンチ1つに2席。席はベンチの上、立つ位置はベンチの前の、歩いて行ける所にある', () => {
    expect(seats).toHaveLength(benches.length * SEATS_PER_BENCH);
    expect(SEATS_PER_BENCH).toBe(2);
    for (const ref of seats) {
      const bench = benches[ref.bench]!;
      const seat = seatSpot(ref)!;
      const stand = standSpot(ref)!;
      // 座った人は広場の真ん中を向く。
      expect(seat.rotation).toBe(bench.rotation);
      // 席はベンチの上（ベンチの形の中）で、ベンチの真ん中から少し横。
      expect(Math.hypot(seat.x - bench.x, seat.z - bench.z)).toBeLessThan(0.6);
      expect(Math.hypot(seat.x - bench.x, seat.z - bench.z)).toBeGreaterThan(0.3);
      // 立つ位置は、押し出されない（どこにもめり込まない）。
      const walkable = resolvePosition(stand.x, stand.z);
      expect(Math.hypot(walkable.x - stand.x, walkable.z - stand.z)).toBeLessThan(1e-6);
      // 立つ位置は広場の真ん中の側で、席から座れる近さ。
      expect(Math.hypot(stand.x, stand.z)).toBeLessThan(Math.hypot(seat.x, seat.z));
      expect(Math.hypot(stand.x - seat.x, stand.z - seat.z)).toBeLessThan(SEAT_REACH - 0.5);
    }
    // 並んだ2席は、体が重ならないくらい離れている。
    const [a, b] = [seatSpot(seats[0]!)!, seatSpot(seats[1]!)!];
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.7);
    expect(seatSpot({ bench: benches.length, seat: 0 })).toBeNull();
    expect(seatSpot({ bench: 0, seat: SEATS_PER_BENCH })).toBeNull();
    expect(seatSpot({ bench: 0, seat: 0.5 })).toBeNull();
  });

  it('広場のどこからでも、何にもぶつからずに席の前まで行ける', () => {
    const random = seededRandom(11);
    const starts = [
      ...Array.from({ length: 30 }, () => {
        const angle = random() * Math.PI * 2;
        const r = 4.2 + random() * 7;
        return resolvePosition(Math.cos(angle) * r, Math.sin(angle) * r);
      }),
      ...portals.map((spec) => portalExit(spec.id)!),
    ];
    for (const ref of seats) {
      const stand = standSpot(ref)!;
      for (const from of starts) {
        const route = routeToSeat(from, ref);
        expect(route.at(-1)).toEqual({ x: stand.x, z: stand.z });
        let at: { x: number; z: number } = from;
        for (const point of route) {
          expect(blocked(at, point), `${ref.bench}:${ref.seat} (${from.x}, ${from.z})`).toBe(false);
          at = point;
        }
      }
    }
  });

  it('いちばん近い空いている席を選ぶ（ベンチや近さでしぼれる）', () => {
    const near = standSpot({ bench: 2, seat: 1 })!;
    expect(nearestSeat(near, () => true)).toEqual({ bench: 2, seat: 1 });
    // 埋まっていれば、となりの席。
    const taken = (ref: { bench: number; seat: number }) => sameSeat(ref, { bench: 2, seat: 1 });
    expect(nearestSeat(near, (ref) => !taken(ref))).toEqual({ bench: 2, seat: 0 });
    // ベンチを決めると、そのベンチの席だけ。どこも空いていなければ無し。
    expect(nearestSeat(near, () => true, { bench: 0 })?.bench).toBe(0);
    expect(nearestSeat(near, (ref) => ref.bench !== 0, { bench: 0 })).toBeNull();
    // 遠すぎれば無し。
    expect(nearestSeat({ x: 0, z: 0 }, () => true, { within: 2 })).toBeNull();
  });
});

describe('噴水のふち（#43）', () => {
  it('広場のどこからでも、何にもぶつからずに噴水のそばまで行ける', () => {
    const random = seededRandom(43);
    const starts = [
      ...Array.from({ length: 60 }, () => {
        const angle = random() * Math.PI * 2;
        const r = 4.5 + random() * 7;
        return resolvePosition(Math.cos(angle) * r, Math.sin(angle) * r);
      }),
      ...portals.map((spec) => portalExit(spec.id)!),
    ];
    for (const from of starts) {
      const route = routeToFountain(from);
      const goal = route.at(-1)!;
      expect(Math.hypot(goal.x, goal.z)).toBeLessThan(FOUNTAIN_RADIUS + 2.2);
      let at: { x: number; z: number } = from;
      for (const point of route) {
        expect(blocked(at, point), `(${from.x}, ${from.z})`).toBe(false);
        at = point;
      }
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
    // ベンチに座る・立つ（#39）。座った姿（3）は、歩く合図では送れない。
    expect(parseClientMessage('{"t":"sit","bench":1,"seat":0}')).toEqual({
      t: 'sit',
      bench: 1,
      seat: 0,
    });
    expect(parseClientMessage('{"t":"stand"}')).toEqual({ t: 'stand' });
    expect(parseClientMessage('{"t":"sit","bench":-1,"seat":0}')).toBeNull();
    expect(parseClientMessage('{"t":"sit","bench":0.5,"seat":0}')).toBeNull();
    expect(parseClientMessage('{"t":"move","x":1,"z":2,"r":0,"m":3}')).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
  });
});
