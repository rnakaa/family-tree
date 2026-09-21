import { describe, expect, it } from 'vitest';
import { defaultLayoutOptions, layoutTree } from '../src/index.js';
import { generatedTree, payload, person, union } from './fixtures.js';
import {
  expectChildOrder,
  expectChildrenCentered,
  expectMarriageLinesHorizontal,
  expectNoOverlap,
  expectRowsAligned,
  familyOf,
  nodeOf,
} from './rules.js';

const o = defaultLayoutOptions;

describe('配置ルール（要件8章）', () => {
  it('子なしの夫婦だけでも配置できる', () => {
    const data = payload(
      [person('a', { birthYear: 1950 }), person('b', { birthYear: 1952 })],
      [union('u1', 'a', 'b')],
    );
    const result = layoutTree(data);
    expect(result.nodes).toHaveLength(2);
    expect(result.families).toHaveLength(0);
    expect(result.marriages).toHaveLength(1);
    expectRowsAligned(result);
    expectNoOverlap(result);
    expectMarriageLinesHorizontal(result);
    // ルール2：夫婦は横に並ぶ。
    expect(nodeOf(result, 'b').x - nodeOf(result, 'a').x).toBeCloseTo(o.nodeWidth + o.spouseGap, 5);
  });

  it('子が多いとき、生まれた順に左から並び、集団の中央が幹の真下に来る', () => {
    const children = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const data = payload(
      [
        person('a', { birthYear: 1930 }),
        person('b', { birthYear: 1932 }),
        // わざと登録順を入れ替えて、生年で並ぶことを確かめる。
        person('c3', { birthYear: 1960 }),
        person('c1', { birthYear: 1955 }),
        person('c5', { birthYear: 1968 }),
        person('c2', { birthYear: 1957 }),
        person('c4', { birthYear: 1963 }),
      ],
      [union('u1', 'a', 'b', ['c3', 'c1', 'c5', 'c2', 'c4'])],
    );
    const result = layoutTree(data);
    expectRowsAligned(result);
    expectNoOverlap(result);
    expectChildrenCentered(result);
    expectChildOrder(result, { u1: children });
    // 子が奇数なら真ん中の子が幹の真下（ルール5）。
    expect(nodeOf(result, 'c3').x).toBeCloseTo(familyOf(result, 'u1').originX, 5);
  });

  it('子が偶数なら真ん中2人の間が幹の真下に来る', () => {
    const data = payload(
      [
        person('a', { birthYear: 1930 }),
        person('b', { birthYear: 1932 }),
        person('c1', { birthYear: 1955 }),
        person('c2', { birthYear: 1957 }),
        person('c3', { birthYear: 1960 }),
        person('c4', { birthYear: 1963 }),
      ],
      [union('u1', 'a', 'b', ['c1', 'c2', 'c3', 'c4'])],
    );
    const result = layoutTree(data);
    const family = familyOf(result, 'u1');
    const middle = (nodeOf(result, 'c2').x + nodeOf(result, 'c3').x) / 2;
    expect(middle).toBeCloseTo(family.originX, 5);
    expectChildrenCentered(result);
  });

  it('双子は出生時刻の順（birthSort）で並ぶ', () => {
    const data = payload(
      [
        person('a', { birthYear: 1930 }),
        person('b', { birthYear: 1932 }),
        person('twinB', { birthSort: 19600401 * 1 + 1, birthYear: 1960 }),
        person('twinA', { birthSort: 19600401, birthYear: 1960 }),
      ],
      [union('u1', 'a', 'b', ['twinB', 'twinA'])],
    );
    const result = layoutTree(data);
    expectChildOrder(result, { u1: ['twinA', 'twinB'] });
  });

  it('生年不明の子は手動の出生順 → 登録順で並ぶ', () => {
    const data = payload(
      [
        person('a'),
        person('b'),
        person('x', { birthOrder: 2 }),
        person('y', { birthOrder: 1 }),
        person('z'),
      ],
      [union('u1', 'a', 'b', ['z', 'x', 'y'])],
    );
    const result = layoutTree(data);
    expectChildOrder(result, { u1: ['y', 'x', 'z'] });
  });

  it('再婚では「元配偶者・本人・現配偶者」の順に並び、それぞれの子が下に付く', () => {
    const data = payload(
      [
        person('self', { birthYear: 1940 }),
        person('ex', { birthYear: 1942 }),
        person('now', { birthYear: 1950 }),
        person('kid1', { birthYear: 1965 }),
        person('kid2', { birthYear: 1968 }),
        person('kid3', { birthYear: 1980 }),
      ],
      [
        union('uEx', 'self', 'ex', ['kid1', 'kid2'], { endReason: 'divorce', startSort: 19630101 }),
        union('uNow', 'self', 'now', ['kid3'], { startSort: 19780101 }),
      ],
    );
    const result = layoutTree(data, { startPersonId: 'self' });
    const ex = nodeOf(result, 'ex');
    const self = nodeOf(result, 'self');
    const now = nodeOf(result, 'now');
    expect(ex.x).toBeLessThan(self.x);
    expect(self.x).toBeLessThan(now.x);
    expectNoOverlap(result);
    expectChildrenCentered(result);
    // 離婚した婚姻の子は元配偶者と本人の中間の下、現配偶者との子はその右。
    expect(familyOf(result, 'uEx').originX).toBeCloseTo((ex.x + self.x) / 2, 5);
    expect(familyOf(result, 'uNow').originX).toBeCloseTo((self.x + now.x) / 2, 5);
    expect(result.marriages.find((m) => m.unionId === 'uEx')?.endReason).toBe('divorce');
  });

  it('養子は破線で描けるよう relation が保持される', () => {
    const data = payload(
      [
        person('a'),
        person('b'),
        person('c1', { birthYear: 1970 }),
        person('c2', { birthYear: 1972 }),
      ],
      [union('u1', 'a', 'b', ['c1', { personId: 'c2', relation: 'adopted' }])],
    );
    const result = layoutTree(data);
    const family = familyOf(result, 'u1');
    expect(family.links.find((l) => l.childPersonId === 'c2')?.relation).toBe('adopted');
    expect(family.links.find((l) => l.childPersonId === 'c1')?.relation).toBe('biological');
  });

  it('片親だけのときは相手が空のUnionになり、幹はアイコンの下から下りる', () => {
    const data = payload(
      [person('mother', { birthYear: 1940 }), person('child', { birthYear: 1970 })],
      [union('u1', 'mother', null, ['child'])],
    );
    const result = layoutTree(data, { startPersonId: 'mother' });
    expect(result.marriages).toHaveLength(0);
    const family = familyOf(result, 'u1');
    const mother = nodeOf(result, 'mother');
    expect(family.originX).toBeCloseTo(mother.x, 5);
    // 婚姻線がないので、幹はアイコンの下端から始まる。
    expect(family.originY).toBeGreaterThan(mother.y);
    expect(nodeOf(result, 'child').x).toBeCloseTo(mother.x, 5);
  });

  it('いとこ婚では片方が分身アイコンになり、本体へ戻れる', () => {
    const data = payload(
      [
        person('root1', { birthYear: 1900 }),
        person('root2', { birthYear: 1902 }),
        person('a', { birthYear: 1930 }),
        person('b', { birthYear: 1933 }),
        person('aSpouse', { birthYear: 1931 }),
        person('bSpouse', { birthYear: 1934 }),
        person('cousin1', { birthYear: 1960 }),
        person('cousin2', { birthYear: 1962 }),
      ],
      [
        union('uRoot', 'root1', 'root2', ['a', 'b']),
        union('uA', 'a', 'aSpouse', ['cousin1']),
        union('uB', 'b', 'bSpouse', ['cousin2']),
        union('uCousins', 'cousin1', 'cousin2', []),
      ],
    );
    const result = layoutTree(data, { startPersonId: 'root1' });
    const ghosts = result.nodes.filter((n) => n.isGhost);
    expect(ghosts.length).toBeGreaterThan(0);
    for (const ghost of ghosts) {
      expect(ghost.primaryNodeId).toBeDefined();
      expect(result.nodes.some((n) => n.id === ghost.primaryNodeId && !n.isGhost)).toBe(true);
    }
    expectRowsAligned(result);
    expectNoOverlap(result);
  });

  it('10世代でもルールが守られる', () => {
    const data = generatedTree(10, 2);
    const result = layoutTree(data);
    const generations = new Set(result.nodes.map((n) => n.generation));
    expect(generations.size).toBe(10);
    expectRowsAligned(result);
    expectNoOverlap(result);
    expectChildrenCentered(result);
  });

  it('同じ入力からは必ず同じ座標が出る', () => {
    const data = generatedTree(6, 3);
    const a = layoutTree(data);
    const b = layoutTree(data);
    expect(a.nodes.map((n) => [n.id, n.x, n.y])).toEqual(b.nodes.map((n) => [n.id, n.x, n.y]));
  });

  it('3,000人でもルールを守り、300ms以内で計算できる', () => {
    const data = generatedTree(12, 3, 3000);
    expect(data.persons.length).toBeGreaterThanOrEqual(2900);
    const started = performance.now();
    const result = layoutTree(data);
    const elapsed = performance.now() - started;
    expectRowsAligned(result);
    expectNoOverlap(result);
    expectChildrenCentered(result);
    expect(elapsed, `配置計算が遅い: ${elapsed.toFixed(0)}ms`).toBeLessThan(300);
  });
});

describe('線の重なりとまたぎ', () => {
  it('横線が重なる世代ではレーンをずらす', () => {
    const persons = [person('g1', { birthYear: 1900 }), person('g2', { birthYear: 1902 })];
    const unions = [union('uTop', 'g1', 'g2', ['a', 'b'])];
    persons.push(person('a', { birthYear: 1930 }), person('b', { birthYear: 1933 }));
    persons.push(person('as', { birthYear: 1931 }), person('bs', { birthYear: 1934 }));
    const aKids = ['a1', 'a2', 'a3'];
    const bKids = ['b1', 'b2', 'b3'];
    for (const [i, k] of aKids.entries()) persons.push(person(k, { birthYear: 1960 + i }));
    for (const [i, k] of bKids.entries()) persons.push(person(k, { birthYear: 1962 + i }));
    unions.push(union('uA', 'a', 'as', aKids), union('uB', 'b', 'bs', bKids));
    const result = layoutTree(payload(persons, unions, { rootPersonId: 'g1' }));
    const lanes = result.families.filter((f) => f.links.length > 1).map((f) => f.lane);
    expect(lanes.length).toBeGreaterThan(1);
    // 同じ世代で重ならない区間なら同じレーンでよい。少なくとも横線同士は重ならない。
    // 同じ高さ（同じレーン・同じ世代）の横線同士だけを比べる。
    const byLane = new Map<string, { left: number; right: number }[]>();
    for (const family of result.families) {
      if (family.right - family.left <= 0.5) continue;
      const key = `${family.lane}@${Math.round(family.stemY)}`;
      const list = byLane.get(key) ?? [];
      for (const other of list) {
        const overlap = Math.min(family.right, other.right) - Math.max(family.left, other.left);
        expect(overlap, '同じレーンの横線が重なっている').toBeLessThan(0);
      }
      list.push({ left: family.left, right: family.right });
      byLane.set(key, list);
    }
  });
});
