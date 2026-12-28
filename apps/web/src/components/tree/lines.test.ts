import type { FamilyEdge, MarriageEdge } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { childPath, divorceMark, familyPaths, hopFor, marriagePath, samePersonPath } from './lines';

const couple = (init: Partial<MarriageEdge> = {}): MarriageEdge => ({
  id: 'm',
  unionId: 'u',
  aNodeId: 'a',
  bNodeId: 'b',
  x1: 0,
  x2: 600,
  y: 100,
  type: 'marriage',
  duplicate: false,
  over: null,
  hops: [],
  ...init,
});

describe('夫婦の線', () => {
  it('ふつうは、丸の縁から縁までまっすぐ引く', () => {
    expect(marriagePath(couple(), 34)).toBe('M 34 100 L 566 100');
  });

  it('間に人が入るときは、その区間だけ持ち上げる', () => {
    const over = { left: 200, right: 400, y: 50 };
    const path = marriagePath(couple({ over }), 34);
    expect(path).toMatch(/^M 34 100 L 184 100 /);
    expect(path).toContain('L 384 50');
    expect(path).toMatch(/ L 566 100$/);
  });

  it('上から下りてくる線は、小さな半円でまたぐ', () => {
    expect(marriagePath(couple({ hops: [300] }), 34)).toContain('A 6 6 0 0 1 306 100');
  });
});

describe('何人も相手がいる人の、遠い相手への線', () => {
  it('本人の丸の肩から上げる。丸の中には線を描かない', () => {
    const path = marriagePath(couple({ over: { left: 17, right: 400, y: 50 } }), 34);
    // 肩は、丸のふち（半径34）の上。
    expect(path).toMatch(/^M 17 70\.\d+ L 17 66 Q 17 50 33 50 /);
    expect(path).toMatch(/ L 566 100$/);
    const back = marriagePath(couple({ over: { left: 200, right: 583, y: 50 } }), 34);
    expect(back).toMatch(/^M 34 100 L 184 100 /);
    expect(back).toMatch(/ Q 583 50 583 66 L 583 70\.\d+$/);
  });
});

describe('離婚の印', () => {
  const near = couple({ x2: 144 });

  it('子への線が下りるところに置く。どちらの親にも寄せない', () => {
    expect(divorceMark(near, { x: 72, y: 100 }, 1)).toMatchObject({ x: 72, y: 100 });
    // 夫婦の線の真ん中とずれるときは、子への線を優先する。
    const over = { left: 92, right: 583, y: 50 };
    expect(divorceMark(couple({ over }), { x: 72, y: 100 }, 1)).toMatchObject({ x: 72, y: 100 });
  });

  it('子がいなければ、線の真ん中。持ち上げた線なら、その上', () => {
    expect(divorceMark(near, null, 1)).toMatchObject({ x: 72, y: 100 });
    const over = { left: 200, right: 400, y: 50 };
    expect(divorceMark(couple({ over }), null, 1)).toMatchObject({ x: 300, y: 50 });
  });

  it('どの拡大率でも、画面で 12px 以上の高さと 1.8px 以上の太さがある', () => {
    for (const zoom of [0.05, 0.1, 0.2, 0.45, 0.74, 1, 2]) {
      const mark = divorceMark(near, null, zoom);
      expect(mark.height * zoom).toBeGreaterThanOrEqual(11.99);
      expect(mark.stroke * zoom).toBeGreaterThanOrEqual(1.79);
    }
  });
});

describe('またぐ印', () => {
  const link = (id: string, x: number) =>
    ({ childNodeId: id, childPersonId: id, relation: 'biological', x, topY: 200 }) as const;
  const family = (hops: number[]): FamilyEdge => ({
    id: 'f',
    unionId: 'u',
    originX: 300,
    originY: 0,
    attachY: 0,
    soloParentId: null,
    stemY: 100,
    childTopY: 200,
    left: 100,
    right: 500,
    lane: 0,
    links: [link('l', 100), link('r', 500)],
    hops,
  });

  it('きょうだいの横線にも、そこをたどる「自分への道」にも、左右どちら向きでも付く', () => {
    const edge = family([200, 400]);
    expect(familyPaths(edge).spine.match(/A 6 6/g)).toHaveLength(2);
    expect(childPath(edge, edge.links[1]!)).toContain('L 394 100 A 6 6 0 0 1 406 100');
    expect(childPath(edge, edge.links[0]!)).toContain('L 206 100 A 6 6 0 0 0 194 100');
  });

  it('曲がり角や隣の印に近くても、縮めて必ず付ける', () => {
    expect(familyPaths(family([114, 250, 258])).spine.match(/A [\d.]+/g)).toEqual([
      'A 4',
      'A 4',
      'A 4',
    ]);
  });

  it('縮めた画面では大きくし、隣のレーンには届かせない', () => {
    expect(hopFor(1)).toEqual({ shape: 'arc', size: 6 });
    expect(hopFor(0.5)).toEqual({ shape: 'arc', size: 10 });
    expect(hopFor(0.3).size).toBeLessThan(14);
  });

  it('人が点になる遠目では、半円ではなく横線を切る。隣が近くても線は残す', () => {
    const far = hopFor(0.1);
    expect(far.shape).toBe('gap');
    const { spine } = familyPaths(family([200]), far);
    expect(spine).not.toContain('A ');
    expect(spine).toContain('L 170 ');
    expect(spine).toContain('M 230 ');
    const near = familyPaths(family([200, 220]), far).spine;
    expect(near).toContain('M 207 ');
    expect(near).toContain('L 213 ');
  });
});

it('同じ人を結ぶ線は、どちら向きでも、丸の肩から肩へ渡る', () => {
  const link = { id: 's', personId: 'p', ghostNodeId: 'p#2', primaryNodeId: 'p', y: 20 };
  expect(samePersonPath({ ...link, x1: 0, y1: 60, x2: 500, y2: 60 })).toBe(
    'M 0 60 Q 0 20 30 20 L 470 20 Q 500 20 500 60',
  );
  expect(samePersonPath({ ...link, x1: 500, y1: 60, x2: 0, y2: 60 })).toBe(
    'M 500 60 Q 500 20 470 20 L 30 20 Q 0 20 0 60',
  );
});
