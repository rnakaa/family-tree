import { describe, expect, it } from 'vitest';
import {
  defaultLayoutOptions,
  type LayoutInput,
  layoutTree,
  openCollapsedFor,
} from '../src/index.js';
import { payload, person, threeGenerationsUp, union } from './fixtures.js';
import {
  expectChildrenCentered,
  expectEveryoneShown,
  expectMarriageLinesHorizontal,
  expectNoOverlap,
  expectRowsAligned,
  familyOf,
  nodeOf,
  tangles,
} from './rules.js';

const everyone = threeGenerationsUp().persons.map((p) => p.id);
const spots = (data: ReturnType<typeof threeGenerationsUp>, input?: LayoutInput) =>
  layoutTree(data, input).nodes.map((n) => [n.id, n.x, n.y]);

describe('先祖の表示', () => {
  it.each([
    ['root も self もなし', {}],
    ['root=自分', { rootPersonId: 'p01-self' }],
    ['self=自分', { selfPersonId: 'p01-self' }],
    ['root=父方の祖父', { rootPersonId: 'p04-ff' }],
  ])('両家の祖父母・曽祖父・おじ・いとこが全員出る（%s）', (_, init) => {
    const result = layoutTree(threeGenerationsUp(init));
    expectEveryoneShown(result, everyone);
    expect(result.nodes.filter((n) => n.isGhost)).toHaveLength(0);
    expect(result.nodes.some((n) => n.hasHiddenParents)).toBe(false);
    expectRowsAligned(result);
    expectNoOverlap(result);
    expectMarriageLinesHorizontal(result);
    expectChildrenCentered(result);
    expect(tangles(result)).toBe(0);
    // それぞれの両親が、それぞれの上に並ぶ。
    const x = (id: string) => nodeOf(result, id).x;
    expect(Math.max(x('p04-ff'), x('p05-fm'))).toBeLessThan(Math.min(x('p06-mf'), x('p07-mm')));
    expect(x('p06-mf')).toBeLessThan(x('p03-mother'));
    expect(x('p03-mother')).toBeLessThan(x('p07-mm'));
  });

  it('だれが開いても同じ図になる', () => {
    const base = spots(threeGenerationsUp());
    expect(spots(threeGenerationsUp({ selfPersonId: 'p01-self' }))).toEqual(base);
    expect(spots(threeGenerationsUp({ selfPersonId: 'p12-cousin' }))).toEqual(base);
  });

  it('親側を畳むと、その先だけが隠れ、開くと戻る', () => {
    const data = threeGenerationsUp();
    const result = layoutTree(data, { collapsedParents: ['p03-mother'] });
    expectEveryoneShown(
      result,
      everyone.filter((id) => !['p06-mf', 'p07-mm', 'p10-mff'].includes(id)),
    );
    expect(nodeOf(result, 'p03-mother').hasHiddenParents).toBe(true);
    expect(nodeOf(result, 'p02-father').canHideParents).toBe(true);
    expect(nodeOf(result, 'p13-stranger').canHideParents).toBe(false);
    expectEveryoneShown(layoutTree(data, { collapsedParents: [] }), everyone);
  });

  it('起点がいる側でも畳める', () => {
    const data = threeGenerationsUp({ rootPersonId: 'p04-ff' });
    const result = layoutTree(data, { collapsedParents: ['p01-self'] });
    expectEveryoneShown(result, ['p01-self', 'p13-stranger']);
  });

  it('見せたい人をじゃましている畳みだけを開く', () => {
    const data = threeGenerationsUp();
    const collapsed = ['p03-mother', 'p02-father', 'p06-mf'];
    expect(openCollapsedFor(data, collapsed, 'p07-mm')).toEqual(['p02-father', 'p06-mf']);
    expect(openCollapsedFor(data, collapsed, 'p01-self')).toEqual(collapsed);
  });

  it('間に挟まるきょうだいは、つなぐ人の外側へ寄せる', () => {
    // 父が弟の上（登録順は父が先）で、母にも妹がいる。どちらの家も真ん中で結ばれる。
    const data = payload(
      ['gf', 'gm', 'hf', 'hm', 'father', 'uncle', 'aunt', 'mother', 'me'].map((id) => person(id)),
      [
        union('u1', 'gf', 'gm', ['father', 'uncle']),
        union('u2', 'hf', 'hm', ['aunt', 'mother']),
        union('u3', 'father', 'mother', ['me']),
      ],
    );
    const result = layoutTree(data);
    expect(result.nodes).toHaveLength(9);
    expectNoOverlap(result);
    expect(tangles(result)).toBe(0);
  });

  it('生まれ順が分かっているときは、両家の左右を入れ替えてでも守る', () => {
    const data = payload(
      [
        ...['gf', 'gm', 'hf', 'hm', 'mother', 'me'].map((id) => person(id)),
        person('father', { gender: 'male', birthYear: 1950 }),
        person('uncle', { gender: 'male', birthYear: 1955 }),
      ],
      [
        union('u1', 'gf', 'gm', ['father', 'uncle']),
        union('u2', 'hf', 'hm', ['mother']),
        union('u3', 'father', 'mother', ['me']),
      ],
    );
    const result = layoutTree(data);
    expect(nodeOf(result, 'mother').x).toBeLessThan(nodeOf(result, 'father').x);
    expect(nodeOf(result, 'father').x).toBeLessThan(nodeOf(result, 'uncle').x);
    expect(tangles(result)).toBe(0);
  });

  it('再婚した人の前の相手も、連れ子も、分身なしで並ぶ', () => {
    const data = payload(
      ['pa', 'pb', 'me', 'wife', 'ex', 'kid', 'step', 'solo'].map((id) => person(id)),
      [
        union('u1', 'pa', 'pb', ['me']),
        union('u2', 'me', 'wife', ['kid']),
        union('u3', 'wife', 'ex', ['step'], { endReason: 'divorce' }),
        union('u4', 'wife', null, ['solo']),
      ],
    );
    const result = layoutTree(data);
    expectEveryoneShown(
      result,
      data.persons.map((p) => p.id),
    );
    expect(result.nodes.some((n) => n.isGhost)).toBe(false);
    expectNoOverlap(result);
    expect(tangles(result)).toBe(0);
  });

  it('つながりのない家族に先祖を足しても、もとの家系図は動かない', () => {
    const persons = ['a', 'b', 'x', 'y', 'z'].map((id) => person(id));
    const before = payload(persons.slice(0, 3), [union('u1', 'a', 'b')]);
    const after = payload(persons, [
      union('u1', 'a', 'b'),
      union('u2', 'y', null, ['x']),
      union('u3', 'z', null, ['y']),
    ]);
    for (const id of ['a', 'b']) {
      const { x, y } = nodeOf(layoutTree(before), id);
      expect(nodeOf(layoutTree(after), id)).toMatchObject({ x, y });
    }
  });

  it('片親の線は、名前の下から、本人の真下に出る', () => {
    const data = payload(
      ['pa', 'wife', 'a', 'b', 'c', 'solo'].map((id) => person(id)),
      [union('u1', 'pa', 'wife', ['a', 'b', 'c']), union('u2', 'wife', null, ['solo'])],
    );
    for (const bottom of [103, 138, 190]) {
      const result = layoutTree(data, { labelBottoms: { wife: bottom } });
      const wife = nodeOf(result, 'wife');
      const line = familyOf(result, 'u2');
      const top = wife.y - defaultLayoutOptions.iconDiameter / 2;
      expect(line.originX).toBeCloseTo(wife.x);
      expect(line.originY).toBeGreaterThan(top + bottom + 4);
      // 横線も、名前より下を通る。
      for (const f of result.families) expect(f.stemY).toBeGreaterThan(line.originY + 4);
      expect(line.childTopY).toBeGreaterThan(line.stemY + 10);
      expectRowsAligned(result);
      expect(tangles(result)).toBe(0);
    }
  });

  it.each([
    ['相手の側', 'a', 'gone'],
    ['先の側', 'gone', 'a'],
  ])('消された親がいても、残った親と子の線は、人数ぶん出る（%s）', (_, first, second) => {
    // 祖父母 → 残った親（きょうだいあり）→ 子2人。消された人は persons にいない。
    const data = payload(
      ['gf', 'gm', 'a', 'aunt', 'c1', 'c2'].map((id) => person(id)),
      [union('u0', 'gf', 'gm', ['a', 'aunt']), union('u1', first, second, ['c1', 'c2'])],
    );
    const result = layoutTree(data);
    expectEveryoneShown(
      result,
      data.persons.map((p) => p.id),
    );
    expect(result.nodes.some((n) => n.isGhost || n.hasHiddenParents)).toBe(false);
    const line = familyOf(result, 'u1');
    expect(line.soloParentId).toBe('a');
    expect(line.originX).toBeCloseTo(nodeOf(result, 'a').x);
    expect(line.links.map((link) => link.childPersonId).sort()).toEqual(['c1', 'c2']);
    // いない相手との夫婦の線は出さない。
    expect(result.marriages.map((marriage) => marriage.unionId)).toEqual(['u0']);
    expect(nodeOf(result, 'c1').generation).toBe(nodeOf(result, 'a').generation + 1);
    expectNoOverlap(result);
    expect(tangles(result)).toBe(0);
  });
});

/** 決まった乱数で、再婚・いとこ婚・養子・片親が入り混じった家系図を作る。 */
function tangled(seed: number, size: number) {
  let state = seed * 7919 + 1;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  const persons = Array.from({ length: size }, (_, i) =>
    person(`p${String(i).padStart(3, '0')}`, {
      gender: random() < 0.5 ? 'male' : 'female',
      birthYear: random() < 0.6 ? 1900 + Math.floor(random() * 100) : null,
    }),
  );
  // 番号の小さい人だけが親になれるようにして、親子の輪ができないようにする。
  const unions = Array.from({ length: Math.floor(size * 0.6) }, (_, i) => {
    const a = Math.floor(random() * (size - 1));
    const b = random() < 0.8 ? Math.floor(random() * (size - 1)) : a;
    const later = persons.slice(Math.max(a, b) + 1).map((p) => p.id);
    const children = later.length
      ? [...new Set(Array.from({ length: Math.floor(random() * 4) }, () => pick(later)))]
      : [];
    return union(
      `u${String(i).padStart(3, '0')}`,
      persons[a]!.id,
      a === b ? null : persons[b]!.id,
      children.map((personId) => ({
        personId,
        relation: random() < 0.85 ? ('biological' as const) : ('adopted' as const),
      })),
      { endReason: random() < 0.2 ? 'divorce' : null },
    );
  });
  return payload(persons, unions, { rootPersonId: random() < 0.5 ? pick(persons).id : null });
}

describe('入り組んだ家系図', () => {
  it('どんな形でも、全員が1か所ずつ出て、重ならない', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const data = tangled(seed, 6 + (seed % 40));
      const ids = data.persons.map((p) => p.id);
      const result = layoutTree(data);
      expectEveryoneShown(result, ids);
      expectRowsAligned(result);
      expectNoOverlap(result);
      expectMarriageLinesHorizontal(result);
      expect(spots(data)).toEqual(result.nodes.map((n) => [n.id, n.x, n.y]));

      // 「畳める」と出した人を畳むと、必ず本人は残り、親が隠れる。隠れた人は、また出せる。
      for (const node of result.nodes.filter((n) => n.canHideParents).slice(0, 4)) {
        const collapsedParents = [node.personId];
        const folded = layoutTree(data, { collapsedParents });
        expect(nodeOf(folded, node.personId).hasHiddenParents).toBe(true);
        const hidden = ids.find((id) => !folded.primaryNodeByPerson[id])!;
        expect(openCollapsedFor(data, collapsedParents, hidden)).toEqual([]);
      }
    }
  });
});
