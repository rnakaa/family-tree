import {
  defaultLayoutOptions,
  type LayoutResult,
  type MarriageEdge,
} from '@family-tree/tree-layout';
import type { Target, Targets } from './links';

/** 図の座標で、「指した所に何があるか」を決める。画面の部品は使わない。 */

export interface Point {
  x: number;
  y: number;
}

const RADIUS = defaultLayoutOptions.iconDiameter / 2;

/** 図の線のうち、押して選べるもの。`family` は、どの子の線とも言えない所（きょうだいの横線）。 */
export type Line =
  | { kind: 'link'; childId: string; unionId: string }
  | { kind: 'family'; unionId: string }
  | { kind: 'couple'; unionId: string };

/** 点から線分までの遠さ。 */
export function distance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

const along = (point: Point, corners: Point[]): number =>
  corners
    .slice(1)
    .reduce((best, to, i) => Math.min(best, distance(point, corners[i]!, to)), Infinity);

/** 夫婦の線の通り道（丸の縁から縁まで）。持ち上げた線は、その上も通る。 */
export function marriageCorners({ x1, x2, y, over }: MarriageEdge): Point[] {
  const ends = [
    { x: x1 + RADIUS, y },
    { x: x2 - RADIUS, y },
  ];
  if (!over) return ends;
  return [
    ...(over.left < x1 + RADIUS ? [] : [ends[0]!]),
    { x: over.left, y },
    { x: over.left, y: over.y },
    { x: over.right, y: over.y },
    { x: over.right, y },
    ...(over.right > x2 - RADIUS ? [] : [ends[1]!]),
  ];
}

/** 指した所にいちばん近い線。`reach` より遠ければ、何もない所。 */
export function lineAt(layout: LayoutResult, point: Point, reach: number): Line | null {
  let best: { far: number; line: Line } | null = null;
  // 同じくらいの近さなら、先に見たもの（子1人の線 → 夫婦の線 → きょうだいの横線）を選ぶ。
  const offer = (far: number, line: Line) => {
    if (far <= reach && (!best || far < best.far - 0.5)) best = { far, line };
  };
  for (const edge of layout.families)
    for (const link of edge.links) {
      const line: Line = { kind: 'link', childId: link.childPersonId, unionId: edge.unionId };
      const branch = [
        { x: link.x, y: edge.stemY },
        { x: link.x, y: link.topY },
      ];
      offer(along(point, branch), line);
      // 子が1人なら、親から子まで全部がその子の線。
      if (edge.links.length === 1)
        offer(
          along(point, [
            { x: edge.originX, y: edge.originY },
            { x: edge.originX, y: edge.stemY },
            { x: link.x, y: edge.stemY },
          ]),
          line,
        );
    }
  for (const link of layout.extraParentLinks) {
    const middle = (link.fromY + link.toY) / 2;
    const childId = link.childNodeId.replace(/#\d+$/, '');
    offer(
      along(point, [
        { x: link.fromX, y: link.fromY },
        { x: link.fromX, y: (link.fromY + middle) / 2 },
        { x: (link.fromX + link.toX) / 2, y: middle },
        { x: link.toX, y: (link.toY + middle) / 2 },
        { x: link.toX, y: link.toY },
      ]),
      { kind: 'link', childId, unionId: link.unionId },
    );
  }
  for (const edge of layout.marriages)
    offer(along(point, marriageCorners(edge)), { kind: 'couple', unionId: edge.unionId });
  for (const edge of layout.families)
    if (edge.links.length > 1)
      offer(
        Math.min(
          along(point, [
            { x: edge.originX, y: edge.originY },
            { x: edge.originX, y: edge.stemY },
          ]),
          along(point, [
            { x: edge.left, y: edge.stemY },
            { x: edge.right, y: edge.stemY },
          ]),
        ),
        { kind: 'family', unionId: edge.unionId },
      );
  return (best as { line: Line } | null)?.line ?? null;
}

/** 引いている先。つなげる人と夫婦の中から、いちばん近いもの。丸の上なら、人を先に見る。 */
export function targetAt(
  layout: LayoutResult,
  targets: Targets,
  point: Point,
  reach: number,
): Target | null {
  let person: { far: number; id: string } | null = null;
  for (const node of layout.nodes) {
    const far = Math.max(0, Math.hypot(node.x - point.x, node.y - point.y) - RADIUS);
    if (far > reach || (person && far >= person.far)) continue;
    // つなげない人の丸の上では、うしろの線にもつながない（見えているものと違うことが起きないように）。
    if (!targets.persons.has(node.personId)) {
      if (far === 0) return null;
      continue;
    }
    person = { far, id: node.personId };
  }
  let union: { far: number; id: string } | null = null;
  for (const edge of layout.marriages) {
    if (!targets.unions.has(edge.unionId)) continue;
    const far = along(point, marriageCorners(edge));
    if (far <= reach && (!union || far < union.far)) union = { far, id: edge.unionId };
  }
  // 夫婦の線から子へ下りる幹も、その夫婦とみなす。
  for (const edge of layout.families) {
    if (!targets.unions.has(edge.unionId)) continue;
    const stem = { x: edge.originX, y: edge.stemY };
    const far = along(point, [{ x: edge.originX, y: edge.originY }, stem]);
    if (far <= reach && (!union || far < union.far)) union = { far, id: edge.unionId };
  }
  if (person && (!union || person.far <= union.far)) return { kind: 'person', personId: person.id };
  return union ? { kind: 'union', unionId: union.id } : null;
}

/** 夫婦の線の真ん中（子への線が下りる所）。引いた線を、ここにつないで見せる。 */
export function coupleMiddles(layout: LayoutResult): Map<string, Point & { unionId: string }> {
  const stems = new Map(
    layout.families.map((edge) => [edge.id.slice(2), { x: edge.originX, y: edge.originY }]),
  );
  return new Map(
    layout.marriages.map((edge) => {
      const x = (edge.x1 + edge.x2) / 2;
      const { over } = edge;
      const middle = { x, y: over && x > over.left && x < over.right ? over.y : edge.y };
      return [edge.id, { ...(stems.get(edge.id) ?? middle), unionId: edge.unionId }];
    }),
  );
}

/** 引いている線。子の丸の上から、つなぐ先へなめらかに。 */
export function dragPath(from: Point, to: Point): string {
  const middle = (from.y + to.y) / 2;
  return `M ${from.x} ${from.y} C ${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
}

/** 画面の端に近いとき、図を送る速さ（1コマの px）。真ん中では 0。 */
export function edgePan(at: number, size: number, margin = 56, fastest = 14): number {
  const inside = Math.min(at, size - at);
  if (inside >= margin) return 0;
  const speed = fastest * (1 - Math.max(0, inside) / margin);
  return at < size / 2 ? speed : -speed;
}
