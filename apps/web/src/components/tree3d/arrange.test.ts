import type { TreePayload } from '@family-tree/shared/pure';
import { layoutTree } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { type Arrangement, arrange } from './arrange';
import { demoFamily } from './demo/family';

const build = (payload: TreePayload) => {
  const layout = layoutTree(payload, { startPersonId: payload.rootPersonId });
  return { payload, layout, made: arrange(payload, layout) };
};
const families = [70, 200, 500].map((count) => ({ count, ...build(demoFamily(count)) }));

/** 段ごとに、角度の順に並べた人。 */
const ringsOf = (made: Arrangement) =>
  made.rings.map((ring) => ({
    ring,
    seats: made.seats
      .filter((seat) => seat.generation === ring.generation)
      .sort((a, b) => a.seat - b.seat),
  }));
const apart = (a: { x: number; y: number; z: number }, b: typeof a) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe.each(families)('立体の並び（$count 人）', ({ count, payload, layout, made }) => {
  it('全員が、1回ずつ出る', () => {
    expect(made.seats).toHaveLength(count);
    expect(new Set(made.seats.map((seat) => seat.personId)).size).toBe(count);
  });

  it('世代は tree-layout の結果のままで、同じ世代は同じ高さ、下の世代ほど低い', () => {
    const generation = new Map(layout.nodes.map((node) => [node.personId, node.generation]));
    const heights = new Map<number, Set<number>>();
    for (const seat of made.seats) {
      expect(seat.generation).toBe(generation.get(seat.personId));
      heights.set(seat.generation, (heights.get(seat.generation) ?? new Set()).add(seat.y));
    }
    const rows = [...heights].sort(([a], [b]) => a - b).map(([, ys]) => [...ys]);
    for (const ys of rows) expect(ys).toHaveLength(1);
    const steps = rows.slice(1).map((ys, i) => rows[i]![0]! - ys[0]!);
    for (const step of steps) expect(step).toBeCloseTo(steps[0]!, 6);
    expect(steps[0]).toBeGreaterThan(0);
  });

  it('席の間隔は、どの段でも同じ', () => {
    for (const { ring, seats } of ringsOf(made)) {
      for (const seat of seats) {
        expect(Math.hypot(seat.x, seat.z)).toBeCloseTo(ring.radius, 6);
        expect(Number.isInteger(seat.seat)).toBe(true);
      }
      for (let i = 1; i < seats.length; i++)
        if (seats[i]!.seat - seats[i - 1]!.seat === 1)
          expect(apart(seats[i]!, seats[i - 1]!)).toBeCloseTo(made.spacing, 6);
    }
  });

  it('重ならない', () => {
    for (const { seats } of ringsOf(made))
      for (let i = 0; i < seats.length; i++)
        for (let k = 0; k < i; k++)
          expect(apart(seats[i]!, seats[k]!)).toBeGreaterThan(made.spacing * 0.999);
  });

  it('夫婦は、隣の席', () => {
    const at = new Map(made.seats.map((seat) => [seat.personId, seat]));
    for (const union of payload.unions) {
      if (!union.partnerAId || !union.partnerBId) continue;
      expect(
        apart(at.get(union.partnerAId)!, at.get(union.partnerBId)!),
        `${union.id} の夫婦が離れている`,
      ).toBeCloseTo(made.spacing, 6);
    }
  });

  it('子は、親の近くの向きにいる', () => {
    const at = new Map(made.seats.map((seat) => [seat.personId, seat]));
    const turns = payload.unions.flatMap((union) => {
      const parents = [union.partnerAId, union.partnerBId].flatMap((id) => (id ? at.get(id)! : []));
      const x = parents.reduce((sum, p) => sum + p.x, 0);
      const z = parents.reduce((sum, p) => sum + p.z, 0);
      // 輪の中心にいる人（いちばん上の夫婦）からは、どの向きも同じ。
      if (parents[0]!.generation === 0) return [];
      return union.children.map((child) => {
        const seat = at.get(child.personId)!;
        const turn = Math.abs(Math.atan2(z, x) - Math.atan2(seat.z, seat.x));
        return Math.min(turn, Math.PI * 2 - turn);
      });
    });
    const mean = turns.reduce((sum, turn) => sum + turn, 0) / turns.length;
    expect((mean * 180) / Math.PI).toBeLessThan(30);
  });

  it('入力の順を変えても、同じ並びになる', () => {
    const shuffled = {
      ...payload,
      persons: [...payload.persons].reverse(),
      unions: [...payload.unions].reverse(),
    };
    expect(build(shuffled).made).toEqual(made);
    expect(arrange(payload, layout)).toEqual(made);
  });
});

describe('立体の並び（小さな家族）', () => {
  const person = (id: string) => ({ id, given: id, variants: [], isLiving: true });
  const family = (ids: string[], unions: [string, string | null, string[]][]): TreePayload => ({
    selfPersonId: null,
    rootPersonId: ids[0] ?? null,
    persons: ids.map(person),
    unions: unions.map(([a, b, kids], i) => ({
      id: `u${i}`,
      partnerAId: a,
      partnerBId: b,
      type: 'marriage',
      children: kids.map((personId, position) => ({ personId, relation: 'biological', position })),
    })),
    generatedAt: '',
  });

  it('誰もいない・1人だけ・つながりのない人がいても、数が合う', () => {
    expect(build(family([], [])).made.seats).toEqual([]);
    expect(build(family(['a'], [])).made.seats).toHaveLength(1);
    const { made } = build(family(['a', 'b', 'c', 'x'], [['a', 'b', ['c']]]));
    expect(made.seats).toHaveLength(4);
    for (const { x, y, z } of made.seats) expect([x, y, z].every(Number.isFinite)).toBe(true);
  });

  it('2回結婚した人は、2人の相手のあいだに座る', () => {
    const { made } = build(
      family(
        ['a', 'b', 'c', 'd', 'e'],
        [
          ['a', 'b', ['d']],
          ['a', 'c', ['e']],
        ],
      ),
    );
    const at = new Map(made.seats.map((seat) => [seat.personId, seat]));
    expect(apart(at.get('a')!, at.get('b')!)).toBeCloseTo(made.spacing, 6);
    expect(apart(at.get('a')!, at.get('c')!)).toBeCloseTo(made.spacing, 6);
  });
});
