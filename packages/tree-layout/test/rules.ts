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
