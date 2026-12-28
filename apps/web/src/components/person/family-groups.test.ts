import type { TreePayload } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import { couplesOf } from '@/lib/couples';
import { childGroups } from './FamilyView';
import { NO_PARTNER, otherParentOf } from './ParentChoice';

type Data = Parameters<typeof childGroups>[0];
const data = (spouses: [string, string | null][], children: [string, string][]) =>
  ({
    spouses: spouses.map(([unionId, personId]) => ({ unionId, personId })),
    children: children.map(([personId, unionId]) => ({ personId, unionId })),
  }) as unknown as Data;

describe('子を、相手ごとに分ける', () => {
  it('相手が1人で、その人との子だけなら、分けない', () => {
    expect(childGroups(data([['u1', 'a']], [['k', 'u1']]))).toBeNull();
    expect(childGroups(data([['u1', null]], [['k', 'u1']]))).toBeNull();
    expect(childGroups(data([], []))).toBeNull();
  });

  it('相手が2人なら、子のいない相手の欄も出す（そこから足せるように）', () => {
    const groups = childGroups(
      data(
        [
          ['u1', 'a'],
          ['u2', 'b'],
        ],
        [['k', 'u2']],
      ),
    )!;
    expect(groups.map((g) => [g.partnerId, g.children.length])).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
  });

  it('連れ子がいれば、「ほかの人との子」として分ける', () => {
    const groups = childGroups(
      data(
        [
          ['u1', 'a'],
          ['u2', null],
        ],
        [
          ['k', 'u1'],
          ['step', 'u2'],
        ],
      ),
    )!;
    expect(groups.map((g) => [g.unionId, g.children.map((c) => c.personId)])).toEqual([
      ['u1', ['k']],
      [null, ['step']],
    ]);
  });
});

describe('もう1人の親', () => {
  const payload = (partners: (string | null)[]) =>
    ({
      persons: [],
      unions: partners.map((partnerBId, i) => ({
        id: `u${i}`,
        partnerAId: 'me',
        partnerBId,
        type: 'marriage',
        endReason: null,
        children: partnerBId ? [] : [{ personId: 'kid', relation: 'biological', position: 0 }],
      })),
    }) as unknown as TreePayload;
  const pick = (partners: (string | null)[], chosen: string | null = null) =>
    otherParentOf(couplesOf(payload(partners), 'me', (id) => id).couples, chosen);

  it('1人ならその人、2人以上なら選ぶまで決めない', () => {
    expect(pick([])).toBe(NO_PARTNER);
    expect(pick(['a'])).toBe('u0');
    expect(pick(['a', 'b'])).toBeNull();
    expect(pick(['a', 'b'], 'u1')).toBe('u1');
  });

  it('片親だけの子は、配偶者を足すときにたずねる', () => {
    expect(couplesOf(payload(['a', null]), 'me', (id) => id).single).toEqual({
      unionId: 'u1',
      childIds: ['kid'],
      children: ['kid'],
    });
  });
});
