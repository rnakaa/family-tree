import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/random';
import {
  bestCandidate,
  bracketSize,
  drawBracket,
  nextSlot,
  roundCount,
  seedOrder,
} from '../src/tournaments';

describe('トーナメントの組み合わせ（#42）', () => {
  it('表の大きさは2・4・8。回戦の数は、その大きさで決まる', () => {
    expect([2, 3, 4, 5, 8].map(bracketSize)).toEqual([2, 4, 4, 8, 8]);
    expect([2, 3, 4, 5, 8].map(roundCount)).toEqual([1, 2, 2, 3, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it('人数が2・4・8でなければ、不戦勝の枠を作る。枠どうしは当たらず、みんな1回ずつ出る', () => {
    for (let count = 2; count <= 8; count++) {
      const entrants = Array.from({ length: count }, (_, index) => `p${index}`);
      const pairs = drawBracket(entrants, seededRandom(count));
      expect(pairs).toHaveLength(bracketSize(count) / 2);
      const placed = pairs.flat().filter((id): id is string => id !== null);
      expect(placed.sort()).toEqual([...entrants].sort());
      const byes = pairs.filter(([a, b]) => a === null || b === null);
      expect(byes).toHaveLength(bracketSize(count) - count);
      expect(pairs.some(([a, b]) => a === null && b === null)).toBe(false);
    }
  });

  it('くじは乱数で決まる（同じ乱数なら、同じ組み合わせ）', () => {
    const entrants = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(drawBracket(entrants, seededRandom(1))).toEqual(drawBracket(entrants, seededRandom(1)));
    expect(drawBracket(entrants, seededRandom(1))).not.toEqual(
      drawBracket(entrants, seededRandom(2)),
    );
  });

  it('勝った人は、次の回戦の決まった所へ入る。決勝の次はない', () => {
    expect(nextSlot({ round: 1, slot: 0 }, 3)).toEqual({ round: 2, slot: 0, side: 0 });
    expect(nextSlot({ round: 1, slot: 3 }, 3)).toEqual({ round: 2, slot: 1, side: 1 });
    expect(nextSlot({ round: 2, slot: 1 }, 3)).toEqual({ round: 3, slot: 0, side: 1 });
    expect(nextSlot({ round: 3, slot: 0 }, 3)).toBeNull();
  });

  it('日時は、来られる人がいちばん多い候補（同じなら早い方）', () => {
    expect(bestCandidate(3, [[0, 1], [1, 2], [1]])).toBe(1);
    expect(bestCandidate(3, [[0], [2]])).toBe(0);
    expect(bestCandidate(1, [[], []])).toBe(0);
  });
});
