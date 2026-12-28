import type { UnionEndReason } from '@family-tree/shared';
import { describe, expect, it } from 'vitest';
import { layoutTree } from '../src/index.js';
import { payload, person, tangled, union } from './fixtures.js';
import {
  expectChildrenCentered,
  expectCrossingsMarked,
  expectEveryoneShown,
  expectMarriageLinesHorizontal,
  expectNoLineOverPeople,
  expectNoOverlap,
  expectRowsAligned,
  familyOf,
  nodeOf,
} from './rules.js';

type Wife = { ended?: UnionEndReason; kids?: number };

/** 夫（両親あり）と、相手が何人か。それぞれに子がいる。step は、最後の相手の連れ子の数。 */
function household(wives: Wife[], { step = 0, parents = true, solo = 0 } = {}) {
  const ids = ['me'];
  const unions = [];
  if (parents) {
    ids.push('pa', 'ma', 'bro');
    unions.push(union('u0', 'pa', 'ma', ['me', 'bro']));
  }
  wives.forEach(({ ended, kids = 1 }, i) => {
    const wife = `w${i}`;
    const children = Array.from({ length: kids }, (_, n) => `k${i}${n}`);
    ids.push(wife, ...children);
    unions.push(
      union(`u${i + 1}`, 'me', wife, children, {
        endReason: ended ?? null,
        startSort: 19600101 + i * 50000,
      }),
    );
  });
  if (step > 0) {
    const children = Array.from({ length: step }, (_, n) => `s${n}`);
    ids.push(...children);
    unions.push(union('u8', `w${wives.length - 1}`, null, children));
  }
  if (solo > 0) {
    ids.push('x0');
    unions.push(union('u9', 'me', null, ['x0']));
  }
  return payload(
    ids.map((id) => person(id)),
    unions,
  );
}

function expectAllRules(data: ReturnType<typeof payload>, centered = true) {
  const result = layoutTree(data);
  expectRowsAligned(result);
  expectNoOverlap(result);
  expectMarriageLinesHorizontal(result);
  // 片親だけの子は、夫婦の子に押されて横へずれることがある（線は、本人の真下から出す）。
  if (centered) expectChildrenCentered(result);
  expectNoLineOverPeople(result);
  expectCrossingsMarked(result);
  expectEveryoneShown(
    result,
    data.persons.map((p) => p.id),
  );
  return result;
}

describe('相手が何人もいる人', () => {
  const ended: Wife = { ended: 'divorce' };
  const kinds: [string, Wife[]][] = [
    ['続いている2人', [{}, {}]],
    ['終わった2人', [ended, ended]],
    ['終わった1人と続いている1人', [ended, {}]],
    ['終わった2人と続いている1人', [ended, ended, {}]],
    ['続いている3人', [{}, {}, {}]],
    ['終わった3人', [ended, ended, ended]],
    ['終わった3人と続いている1人', [ended, ended, ended, {}]],
    ['続いている5人', [{}, {}, {}, {}, {}]],
    ['子の多い相手が間にいる', [ended, { ended: 'divorce', kids: 5 }, { kids: 3 }, { kids: 2 }]],
    ['子のいない相手が混ざる', [{ kids: 0 }, { kids: 0 }, { kids: 2 }, { kids: 0 }]],
  ];
  it.each(kinds)('%s：線が、ほかの人の丸や名前の上を通らない', (_, wives) => {
    for (const parents of [true, false])
      for (const step of [0, 2])
        for (const solo of [0, 1])
          expectAllRules(household(wives, { parents, step, solo }), !step && !solo);
  });

  it('2人だけなら、本人の左右に1人ずつ置いて、どちらとも直接つなぐ', () => {
    const result = layoutTree(household([{}, {}]));
    const me = nodeOf(result, 'me').x;
    expect(nodeOf(result, 'w0').x).toBeLessThan(me);
    expect(nodeOf(result, 'w1').x).toBeGreaterThan(me);
    for (const line of result.marriages) expect(line.over).toBeNull();
  });

  it('遠くの相手との子は、その相手のすぐそばに下がる', () => {
    const result = layoutTree(household([ended, ended, {}]));
    const far = result.marriages.find((line) => line.unionId === 'u1')!;
    expect(far.over).not.toBeNull();
    const { originX, originY } = familyOf(result, 'u1');
    expect(originX).toBeGreaterThan(nodeOf(result, 'w0').x);
    expect(originX).toBeLessThan(nodeOf(result, 'w1').x);
    expect(originY).toBe(far.y);
  });
});

describe('入り組んだ家系図でも', () => {
  it('夫婦の線は、間の人の上を通らない', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const result = layoutTree(tangled(seed, 6 + (seed % 40)));
      expectNoOverlap(result);
      expectNoLineOverPeople(result);
    }
  });
});
