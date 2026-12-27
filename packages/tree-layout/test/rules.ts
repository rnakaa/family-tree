import { expect } from 'vitest';
import { defaultLayoutOptions, type LayoutOptions, type LayoutResult } from '../src/index.js';

const EPS = 0.51;

/** ルール1：同じ世代は同じ高さの行に並ぶ。 */
export function expectRowsAligned(result: LayoutResult): void {
  const yByGeneration = new Map<number, number>();
  for (const node of result.nodes) {
    const known = yByGeneration.get(node.generation);
    if (known === undefined) yByGeneration.set(node.generation, node.y);
    else
      expect(Math.abs(node.y - known), `世代 ${node.generation} の行がそろっていない`).toBeLessThan(
        EPS,
      );
  }
}

/** ルール7：アイコン同士は最低間隔を空ける（＝重ならない）。 */
export function expectNoOverlap(
  result: LayoutResult,
  o: LayoutOptions = defaultLayoutOptions,
): void {
  const byGeneration = new Map<number, number[]>();
  for (const node of result.nodes) {
    const list = byGeneration.get(node.generation);
    if (list) list.push(node.x);
    else byGeneration.set(node.generation, [node.x]);
  }
  for (const [generation, xs] of byGeneration) {
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      const gap = xs[i]! - xs[i - 1]!;
      expect(gap, `世代 ${generation} でアイコンが近すぎる (${gap.toFixed(1)}px)`).toBeGreaterThan(
        o.nodeWidth + o.minGap - EPS,
      );
    }
  }
}

/** ルール5：子の集団の中央が、婚姻線の中間点の真下に来る。 */
export function expectChildrenCentered(result: LayoutResult, tolerance = EPS): void {
  for (const family of result.families) {
    const xs = family.links.map((l) => l.x).sort((a, b) => a - b);
    const n = xs.length;
    const center = n % 2 === 1 ? xs[(n - 1) / 2]! : (xs[n / 2 - 1]! + xs[n / 2]!) / 2;
    expect(
      Math.abs(center - family.originX),
      `union ${family.unionId}: 子の中央 ${center.toFixed(1)} が幹 ${family.originX.toFixed(1)} とずれている`,
    ).toBeLessThan(tolerance);
  }
}

/** ルール4：子は指定した順に左から並ぶ。 */
export function expectChildOrder(result: LayoutResult, expected: Record<string, string[]>): void {
  for (const [unionId, order] of Object.entries(expected)) {
    const family = result.families.find((f) => f.unionId === unionId);
    expect(family, `union ${unionId} の子の線が見つからない`).toBeDefined();
    const actual = [...family!.links].sort((a, b) => a.x - b.x).map((l) => l.childPersonId);
    expect(actual).toEqual(order);
  }
}

/** ルール2：夫婦は同じ高さで水平に結ばれる。 */
export function expectMarriageLinesHorizontal(result: LayoutResult): void {
  const nodeById = new Map(result.nodes.map((n) => [n.id, n]));
  for (const marriage of result.marriages) {
    const a = nodeById.get(marriage.aNodeId)!;
    const b = nodeById.get(marriage.bNodeId)!;
    expect(a.generation).toBe(b.generation);
    expect(Math.abs(marriage.y - (a.y + marriage.drop))).toBeLessThan(EPS);
    expect(marriage.x1).toBeLessThan(marriage.x2);
  }
}

export function nodeOf(result: LayoutResult, personId: string) {
  const node = result.nodes.find((n) => n.personId === personId && !n.isGhost);
  expect(node, `人物 ${personId} のノードが見つからない`).toBeDefined();
  return node!;
}

export function familyOf(result: LayoutResult, unionId: string) {
  const family = result.families.find((f) => f.unionId === unionId);
  expect(family, `union ${unionId} の家族線が見つからない`).toBeDefined();
  return family!;
}

/** 全員が、本体としてちょうど1か所に出ている。 */
export function expectEveryoneShown(result: LayoutResult, personIds: string[]): void {
  const shown = result.nodes.filter((n) => !n.isGhost).map((n) => n.personId);
  expect([...shown].sort()).toEqual([...personIds].sort());
  expect(new Set(result.nodes.map((n) => n.id)).size).toBe(result.nodes.length);
}

/** 線どうしの交わりと、夫婦の線に割り込んだ人の数。 */
export function tangles(result: LayoutResult): number {
  type Line = { owner: string; x1: number; x2: number; y1: number; y2: number };
  const flat: Line[] = [];
  const upright: Line[] = [];
  for (const f of result.families) {
    const add = (list: Line[], x1: number, x2: number, y1: number, y2: number) =>
      list.push({ owner: f.id, x1, x2, y1, y2 });
    add(upright, f.originX, f.originX, f.originY, f.stemY);
    if (f.right - f.left > 1) add(flat, f.left, f.right, f.stemY, f.stemY);
    for (const link of f.links) add(upright, link.x, link.x, f.stemY, link.topY);
  }
  for (const m of result.marriages) {
    flat.push({ owner: `m-${m.unionId}`, x1: m.x1, x2: m.x2, y1: m.y, y2: m.y });
  }
  let count = 0;
  for (const h of flat) {
    for (const v of upright) {
      if (v.owner === h.owner || v.x1 <= h.x1 + 0.5 || v.x1 >= h.x2 - 0.5) continue;
      if (v.y1 < h.y1 - 0.5 && v.y2 > h.y1 + 0.5) count++;
    }
  }
  for (const m of result.marriages) {
    if (m.drop > 0) continue;
    for (const n of result.nodes) {
      if (Math.abs(n.y - m.y) < 1 && n.x > m.x1 + 1 && n.x < m.x2 - 1) count++;
    }
  }
  return count;
}

/** 同じ人は、本体も分身も、同じ段に出る。 */
export function expectSamePersonSameRow(result: LayoutResult): void {
  const nodeById = new Map(result.nodes.map((n) => [n.id, n]));
  for (const ghost of result.nodes.filter((n) => n.isGhost)) {
    const primary = nodeById.get(ghost.primaryNodeId!)!;
    expect(ghost.generation, `${ghost.personId} の本体と分身の世代が違う`).toBe(primary.generation);
    expect(Math.abs(ghost.y - primary.y)).toBeLessThan(EPS);
  }
}

/** どの線も、つながっていない人の丸や名前の上を通らない。 */
export function expectNoLineOverPeople(
  result: LayoutResult,
  o: LayoutOptions = defaultLayoutOptions,
): void {
  const half = o.iconDiameter / 2;
  const hit = (x1: number, x2: number, y1: number, y2: number, ends: string[], what: string) => {
    for (const n of result.nodes) {
      if (ends.includes(n.id)) continue;
      const across = n.x + half > x1 && n.x - half < x2;
      const along = n.y - half + 1 < y2 && n.y - half + o.nodeHeight - 1 > y1;
      if (across && along) expect.fail(`${what} が ${n.id} の上を通っている`);
    }
  };
  for (const m of result.marriages) {
    const ends = [m.aNodeId, m.bNodeId];
    if (m.drop > 0) continue;
    if (!m.over) hit(m.x1, m.x2, m.y, m.y, ends, m.id);
    else {
      hit(m.x1, m.over.left, m.y, m.y, ends, m.id);
      hit(m.over.right, m.x2, m.y, m.y, ends, m.id);
      hit(m.over.left, m.over.right, m.over.y, m.over.y, [], m.id);
      for (const x of [m.over.left, m.over.right]) hit(x, x, m.over.y, m.y, ends, m.id);
    }
  }
  for (const f of result.families) {
    const parent = result.nodes.find((n) => n.personId === f.soloParentId && !n.isGhost)?.id ?? '';
    hit(f.originX, f.originX, f.originY, f.stemY, [parent], f.id);
    hit(f.left, f.right, f.stemY, f.stemY, [], f.id);
    for (const l of f.links) hit(l.x, l.x, f.stemY, l.topY, [l.childNodeId], f.id);
  }
  for (const s of result.samePersonLinks) {
    if (nodeAt(result, s.ghostNodeId).y !== nodeAt(result, s.primaryNodeId).y) continue;
    hit(Math.min(s.x1, s.x2), Math.max(s.x1, s.x2), s.y, s.y, [], s.id);
  }
}

const nodeAt = (result: LayoutResult, id: string) => result.nodes.find((n) => n.id === id)!;
