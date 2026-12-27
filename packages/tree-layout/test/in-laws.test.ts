import { describe, expect, it } from 'vitest';
import { layoutTree } from '../src/index.js';
import { familiesOnBothSides, grownTree, payload, person, tangled, union } from './fixtures.js';
import {
  expectChildrenCentered,
  expectCrossingsMarked,
  expectEveryoneShown,
  expectMarriageLinesHorizontal,
  expectNoLineOverPeople,
  expectNoOverlap,
  expectRowsAligned,
  expectSamePersonSameRow,
  nodeOf,
} from './rules.js';

const ghosts = (result: ReturnType<typeof layoutTree>) => result.nodes.filter((n) => n.isGhost);

function expectAllRules(result: ReturnType<typeof layoutTree>): void {
  expectRowsAligned(result);
  expectNoOverlap(result);
  expectMarriageLinesHorizontal(result);
  expectSamePersonSameRow(result);
  expectNoLineOverPeople(result);
  expectCrossingsMarked(result);
}

describe('両方に実家がある夫婦', () => {
  it.each([
    ['起点なし', {}],
    ['起点=孫', { rootPersonId: 'p23-kid' }],
    ['起点=夫の父', { rootPersonId: 'p20-hf' }],
  ])('間に両親の夫婦の線があっても、相手の実家を分身なしで隣につなぐ（%s）', (_, init) => {
    const data = familiesOnBothSides(init);
    const result = layoutTree(data);
    expectAllRules(result);
    expectChildrenCentered(result);
    expectEveryoneShown(
      result,
      data.persons.map((p) => p.id),
    );
    expect(ghosts(result)).toHaveLength(0);
    // 夫婦のあいだに、ほかの人は入らない。
    for (const [a, b] of [
      ['p13-sister', 'p19-husband'],
      ['p12-brother', 'p14-wife'],
    ] as const) {
      const [from, to] = [nodeOf(result, a), nodeOf(result, b)];
      expect(from.generation).toBe(to.generation);
      const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
      const between = result.nodes.filter(
        (n) => n.generation === from.generation && n.x > left && n.x < right,
      );
      expect(between.map((n) => n.id)).toEqual([]);
    }
  });

  it('間に人が入る夫婦の線は、その人たちの上へ持ち上げる', () => {
    const result = layoutTree(familiesOnBothSides());
    const lifted = result.marriages.filter((m) => m.over);
    expect(lifted.length).toBeGreaterThan(0);
    for (const { over, x1, x2, y } of lifted) {
      expect(over!.y).toBeLessThan(y - 36);
      expect(over!.left).toBeGreaterThan(x1);
      expect(over!.right).toBeLessThan(x2);
    }
    expect(result.bounds.minY).toBe(0);
    for (const { over } of lifted) expect(over!.y).toBeGreaterThanOrEqual(0);
  });

  /** 夫婦の両方の実家に、さらに上の世代やおじ・おばを足す。 */
  const elders = {
    夫の父の両親: [union('x1', 'hff', 'hfm', ['p20-hf'])],
    夫の父の両親ときょうだい: [
      union('x1', 'hff', 'hfm', ['p20-hf', 'hf-bro']),
      union('x2', 'hf-bro', 'hf-bro-wife', ['h-cousin']),
    ],
    '夫の父と母の、それぞれの両親': [
      union('x1', 'hff', 'hfm', ['p20-hf']),
      union('x3', 'hmf', 'hmm', ['p21-hm']),
    ],
    妻の父の両親: [union('x5', 'wff', 'wfm', ['p15-wf'])],
    '両家の全部と、さらに1世代上': [
      union('x1', 'hff', 'hfm', ['p20-hf', 'hf-bro']),
      union('x2', 'hf-bro', 'hf-bro-wife', ['h-cousin']),
      union('x3', 'hmf', 'hmm', ['p21-hm', 'hm-bro']),
      union('x4', 'hfff', 'hffm', ['hff']),
      union('x5', 'wff', 'wfm', ['p15-wf']),
    ],
  };
  it.each(Object.entries(elders))(
    '%sを足しても、分身なしでつながり、交わりには印がある',
    (_, more) => {
      const base = familiesOnBothSides();
      const known = new Set(base.persons.map((p) => p.id));
      const added = [
        ...new Set(
          more.flatMap((u) => [u.partnerAId!, u.partnerBId!, ...u.children.map((c) => c.personId)]),
        ),
      ].filter((id) => !known.has(id));
      const data = payload(
        [...base.persons, ...added.map((id) => person(id))],
        [...base.unions, ...more],
        { rootPersonId: null },
      );
      const result = layoutTree(data);
      expectAllRules(result);
      expectChildrenCentered(result);
      expectEveryoneShown(
        result,
        data.persons.map((p) => p.id),
      );
      expect(ghosts(result)).toHaveLength(0);
    },
  );

  it('1人っ子へまっすぐ下りる線も、よその家のきょうだいの横線の上に、またぐ印を付ける', () => {
    const base = familiesOnBothSides();
    const result = layoutTree(
      payload(
        [...base.persons, person('wff'), person('wfm')],
        [...base.unions, union('x5', 'wff', 'wfm', ['p15-wf'])],
        { rootPersonId: null },
      ),
    );
    const siblings = result.families.find((f) => f.unionId === 'u01')!;
    expect(siblings.hops).toEqual([nodeOf(result, 'p15-wf').x]);
  });

  it('3人きょうだいの全員が、相手の実家とつながる', () => {
    const kids = ['a', 'b', 'c'];
    const persons = ['f', 'm', ...kids].map((id, i) => person(id, { birthYear: 1950 + i * 3 }));
    const unions = [union('u0', 'f', 'm', kids)];
    for (const kid of kids) {
      for (const role of ['s', 'sf', 'sm', 'ss']) persons.push(person(`${kid}-${role}`));
      unions.push(union(`u-${kid}`, `${kid}-sf`, `${kid}-sm`, [`${kid}-s`, `${kid}-ss`]));
      unions.push(union(`v-${kid}`, kid, `${kid}-s`));
    }
    const result = layoutTree(payload(persons, unions));
    expectAllRules(result);
    expectChildrenCentered(result);
    expect(ghosts(result)).toHaveLength(0);
  });
});

describe('分身が残る形', () => {
  it('いとこ婚では、同じ人どうしを線で結ぶ', () => {
    const data = payload(
      ['g1', 'g2', 'a', 'b', 'c', 'x', 'y', 'z'].map((id) => person(id)),
      [
        union('u1', 'g1', 'g2', ['a', 'c', 'b']),
        union('u2', 'a', null, ['x']),
        union('u3', 'b', null, ['y']),
        union('u4', 'c', null, ['z']),
        union('u5', 'x', 'y'),
      ],
    );
    const result = layoutTree(data);
    expectAllRules(result);
    expect(result.samePersonLinks).toHaveLength(1);
    const [link] = result.samePersonLinks;
    const ghost = result.nodes.find((n) => n.id === link!.ghostNodeId)!;
    expect(ghost.isGhost).toBe(true);
    expect(ghost.primaryNodeId).toBe(link!.primaryNodeId);
    expect(link!.y).toBeLessThan(ghost.y - 36);
  });

  it('おじと姪の結婚でも、おじを姪の段まで下げて、同じ段に出す', () => {
    const data = payload(
      ['g1', 'g2', 'brother', 'uncle', 'niece', 'son', 'aunt'].map((id) => person(id)),
      [
        union('u1', 'g1', 'g2', ['brother', 'uncle', 'aunt']),
        union('u2', 'brother', null, ['niece']),
        union('u3', 'uncle', 'niece', ['son']),
      ],
    );
    const result = layoutTree(data);
    expectAllRules(result);
    const row = (id: string) => nodeOf(result, id).generation;
    expect(row('uncle')).toBe(row('niece'));
    expect(row('son')).toBe(row('niece') + 1);
    expect(row('aunt')).toBe(row('brother'));
    const links = result.families.find((f) => f.unionId === 'u1')!.links;
    expect(links.find((l) => l.childPersonId === 'uncle')!.topY).toBe(
      nodeOf(result, 'uncle').y - 36,
    );
  });

  it('兄弟が、別の家のおばと姪と結婚しても、同じ段に出す', () => {
    const data = payload(
      ['f', 'm', 'b1', 'b2', 'g', 'h', 'aunt', 'sis', 'niece'].map((id) => person(id)),
      [
        union('u1', 'f', 'm', ['b1', 'b2']),
        union('u2', 'g', 'h', ['aunt', 'sis']),
        union('u3', 'sis', null, ['niece']),
        union('u4', 'b1', 'aunt'),
        union('u5', 'b2', 'niece'),
      ],
    );
    expectAllRules(layoutTree(data));
  });

  it('自分の子孫との結婚という、ありえない登録でも止まらない', () => {
    const data = payload(
      ['a', 'b', 'c'].map((id) => person(id)),
      [union('u1', 'a', null, ['b']), union('u2', 'b', null, ['c']), union('u3', 'a', 'c')],
    );
    const result = layoutTree(data);
    expectRowsAligned(result);
    expectNoOverlap(result);
  });
});

describe('線の交わり', () => {
  it('入り組んだ家系図でも、交わる所には必ず印があり、線が重なって走らない', () => {
    for (let seed = 1; seed <= 300; seed++)
      expectCrossingsMarked(layoutTree(tangled(seed, 6 + (seed % 40))));
  });

  it('大きな家系図でも同じ', () => {
    for (let seed = 1; seed <= 40; seed++) expectCrossingsMarked(layoutTree(grownTree(seed, 200)));
  });

  it('夫婦の子と、片方だけの子がいる人では、2本の線が並んで重ならない', () => {
    const data = payload(
      ['a', 'b', 'c1', 'c2', 's1', 's2', 's3'].map((id) => person(id)),
      [union('u1', 'a', 'b', ['c1', 'c2']), union('u2', 'b', null, ['s1', 's2', 's3'])],
    );
    expectAllRules(layoutTree(data));
  });
});

describe('家族が1人ずつ足して育てた家系図', () => {
  it.each([
    ['ふつうの結婚だけ', 0, 0.01],
    ['いとこ婚や、世代の違う結婚もある', 0.05, 0.6],
  ])('%s：決まりを守り、同じ人は必ず同じ段に出る', (_, kin, most) => {
    let split = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const data = grownTree(seed, 70, kin);
      const result = layoutTree(data);
      expectAllRules(result);
      expectChildrenCentered(result);
      expectEveryoneShown(
        result,
        data.persons.map((p) => p.id),
      );
      if (ghosts(result).length > 0) split++;
    }
    expect(split / 100).toBeLessThanOrEqual(most);
  });
});
