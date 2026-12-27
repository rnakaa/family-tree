import type { TreePayload } from '@family-tree/shared/pure';
import { layoutTree } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { bloodline } from './kin';
import { ownMarriages } from './lines';

/** 夫婦と子を [夫婦のID, 親, 親, 子] で書いた、架空の家族。 */
type Couple = [id: string, a: string, b: string | null, children: string[]];

/** 「me」から先祖へたどったとき、光る夫婦の線（並びの計算から通しで見る）。 */
function lit(couples: Couple[]) {
  const ids = [...new Set(couples.flatMap(([, a, b, kids]) => [a, ...(b ? [b] : []), ...kids]))];
  const payload = {
    selfPersonId: 'me',
    rootPersonId: 'me',
    persons: ids.map((id) => ({ id, given: id, variants: [], isLiving: true })),
    unions: couples.map(([id, partnerAId, partnerBId, children]) => ({
      id,
      partnerAId,
      partnerBId,
      type: 'marriage',
      children: children.map((personId, position) => ({
        personId,
        relation: 'biological',
        position,
      })),
    })),
  } as unknown as TreePayload;
  const layout = layoutTree(payload);
  const line = bloodline(payload, 'me', 'ancestors');
  const own = new Set(layout.nodes.filter((n) => line.has(n.personId)).map((n) => n.id));
  const chosen = ownMarriages(layout, own);
  const edges = layout.marriages.filter((edge) => chosen.has(edge.id));
  expect(edges).toHaveLength(chosen.size);
  return { layout, edges, unions: edges.map((edge) => edge.unionId).sort() };
}

describe('自分へつながる道の、夫婦の線', () => {
  it('両親と、両家の祖父母の線が光る', () => {
    const { unions } = lit([
      ['parents', 'dad', 'mom', ['me']],
      ['dads', 'gf', 'gm', ['dad']],
      ['moms', 'mgf', 'mgm', ['mom']],
    ]);
    expect(unions).toEqual(['dads', 'moms', 'parents']);
  });

  it('おじ・きょうだい・自分の夫婦の線は光らない', () => {
    const { unions } = lit([
      ['grand', 'gf', 'gm', ['dad', 'uncle']],
      ['parents', 'dad', 'mom', ['me', 'sister']],
      ['uncles', 'uncle', 'aunt', ['cousin']],
      ['sisters', 'sister', 'inlaw', ['niece']],
      ['mine', 'me', 'spouse', ['kid']],
    ]);
    expect(unions).toEqual(['grand', 'parents']);
  });

  it('片親なら、光る夫婦の線はない', () => {
    expect(lit([['solo', 'mom', null, ['me']]]).unions).toEqual([]);
  });

  it('先祖の再婚相手との線は、きょうだいがいても光らない', () => {
    const { unions } = lit([
      ['first', 'dad', 'mom', ['me']],
      ['second', 'dad', 'stepmom', ['half']],
      ['third', 'mom', 'stepdad', []],
    ]);
    expect(unions).toEqual(['first']);
  });

  it('いとこ婚で2か所に出る夫婦は、子が下がる方だけが光る', () => {
    const { layout, edges, unions } = lit([
      ['top', 'ggf', 'ggm', ['a', 'b']],
      ['as', 'a', 'a2', ['dad']],
      ['bs', 'b', 'b2', ['mom']],
      ['parents', 'dad', 'mom', ['me']],
    ]);
    expect(layout.marriages.filter((edge) => edge.unionId === 'parents')).toHaveLength(2);
    expect(unions).toEqual(['as', 'bs', 'parents', 'top']);
    expect(edges.every((edge) => !edge.duplicate)).toBe(true);
  });

  it('自分が図にいなければ、何も光らない', () => {
    const { layout } = lit([['parents', 'dad', 'mom', ['me']]]);
    expect(ownMarriages(layout, null).size).toBe(0);
  });
});
