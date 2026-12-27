import type { ChildLink, FamilyEdge, MarriageEdge, SamePersonLink } from '@family-tree/tree-layout';

const CORNER = 10;

export interface FamilyPaths {
  /** 幹と、きょうだいの横線。 */
  spine: string;
  /** 子ごとの枝。養子・継子は破線にする。 */
  branches: { key: string; d: string; dashed: boolean }[];
}

/**
 * 婚姻線の中間から子へ下ろす線を組み立てる（要件 8章「線の形」）。
 * 曲がり角は半径10pxの角丸、交差箇所は小さな半円でまたぐ。
 */
export function familyPaths(edge: FamilyEdge): FamilyPaths {
  const { originX, originY, stemY, left, right, links, hops } = edge;
  const hasHorizontal = right - left > 1;

  if (!hasHorizontal) {
    // 子が1人で、親の中間の真下にいる場合はまっすぐ下ろす。
    const child = links[0];
    return {
      spine: `M ${originX} ${originY} L ${originX} ${stemY}`,
      branches: child
        ? [
            {
              key: child.childNodeId,
              d: `M ${child.x} ${stemY} L ${child.x} ${child.topY}`,
              dashed: child.relation !== 'biological',
            },
          ]
        : [],
    };
  }

  const childXs = new Set(links.map((link) => round(link.x)));
  const leftGoesDown = childXs.has(round(left));
  const rightGoesDown = childXs.has(round(right));
  const radius = Math.min(CORNER, (right - left) / 2);

  const parts: string[] = [`M ${originX} ${originY} L ${originX} ${stemY}`];
  parts.push(`M ${left} ${stemY + (leftGoesDown ? radius : -radius)}`);
  parts.push(`Q ${left} ${stemY} ${left + radius} ${stemY}`);
  parts.push(across(left + radius, right - radius, stemY, hops));
  parts.push(`Q ${right} ${stemY} ${right} ${stemY + (rightGoesDown ? radius : -radius)}`);

  const branches = links.map((link) => {
    const isEnd = round(link.x) === round(left) || round(link.x) === round(right);
    const from = isEnd ? stemY + radius : stemY;
    return {
      key: link.childNodeId,
      d: `M ${link.x} ${from} L ${link.x} ${link.topY}`,
      dashed: link.relation !== 'biological',
    };
  });

  return { spine: parts.join(' '), branches };
}

/** 横線。他の家族の線をまたぐところは小さな半円にして、つながっていないことを示す。 */
function across(from: number, to: number, y: number, hops: number[]): string {
  const parts: string[] = [];
  let cursor = from;
  for (const hop of hops) {
    if (hop <= cursor + 4 || hop >= to - 4) continue;
    parts.push(`L ${hop - 4} ${y}`, `A 4 4 0 0 1 ${hop + 4} ${y}`);
    cursor = hop + 4;
  }
  parts.push(`L ${to} ${y}`);
  return parts.join(' ');
}

/** 親の線の真ん中から、子1人までの道。 */
export function childPath(edge: FamilyEdge, link: ChildLink): string {
  const { originX, originY, stemY } = edge;
  const dx = link.x - originX;
  if (Math.abs(dx) < 1) return `M ${originX} ${originY} L ${originX} ${link.topY}`;
  const side = Math.sign(dx);
  const isEnd = round(link.x) === round(edge.left) || round(link.x) === round(edge.right);
  const radius = isEnd ? Math.min(CORNER, (edge.right - edge.left) / 2, Math.abs(dx)) : 0;
  return [
    `M ${originX} ${originY} L ${originX} ${stemY}`,
    `L ${link.x - side * radius} ${stemY}`,
    `Q ${link.x} ${stemY} ${link.x} ${stemY + radius}`,
    `L ${link.x} ${link.topY}`,
  ].join(' ');
}

/**
 * 婚姻線。隣り合わない相手は下にずらして、間のアイコンを避ける。
 * 間に別の家族が入るときは、その人たちの上へ、なだらかに持ち上げる。
 */
export function marriagePath(edge: MarriageEdge, iconRadius: number): string {
  // 円のふちにぴたりと付ける。離すと切れて見え、詰めすぎると円に食い込む。
  const gap = iconRadius;
  if (edge.over) {
    const { left, right, y } = edge.over;
    const bend = 16;
    return [
      `M ${edge.x1 + gap} ${edge.y}`,
      across(edge.x1 + gap, left - bend, edge.y, edge.hops),
      `Q ${left} ${edge.y} ${left} ${edge.y - bend}`,
      `L ${left} ${y + bend}`,
      `Q ${left} ${y} ${left + bend} ${y}`,
      across(left + bend, right - bend, y, edge.hops),
      `Q ${right} ${y} ${right} ${y + bend}`,
      `L ${right} ${edge.y - bend}`,
      `Q ${right} ${edge.y} ${right + bend} ${edge.y}`,
      across(right + bend, edge.x2 - gap, edge.y, edge.hops),
    ].join(' ');
  }
  if (edge.drop === 0) {
    return `M ${edge.x1 + gap} ${edge.y} ${across(edge.x1 + gap, edge.x2 - gap, edge.y, edge.hops)}`;
  }
  const top = edge.y - edge.drop;
  const radius = 8;
  return [
    `M ${edge.x1} ${top + gap}`,
    `L ${edge.x1} ${edge.y - radius}`,
    `Q ${edge.x1} ${edge.y} ${edge.x1 + radius} ${edge.y}`,
    `L ${edge.x2 - radius} ${edge.y}`,
    `Q ${edge.x2} ${edge.y} ${edge.x2} ${edge.y - radius}`,
    `L ${edge.x2} ${top + gap}`,
  ].join(' ');
}

/** 離婚を示す、線の上の斜め2本線。 */
export function divorceMarks(
  edge: MarriageEdge,
): { x1: number; y1: number; x2: number; y2: number }[] {
  const center = (edge.x1 + edge.x2) / 2;
  const { over } = edge;
  const y = over && center > over.left && center < over.right ? over.y : edge.y;
  return [-4, 4].map((offset) => ({
    x1: center + offset - 4,
    y1: y + 6,
    x2: center + offset + 4,
    y2: y - 6,
  }));
}

/** 2か所に出ている同じ人を結ぶ線。丸の肩から上がり、人の上を渡って、もう片方の肩へ下りる。 */
export function samePersonPath({ x1, y1, x2, y2, y }: SamePersonLink): string {
  if (Math.abs(y1 - y2) > 1) {
    // 段が違うのは、ありえない登録（自分の子孫との結婚など）のときだけ。
    const middle = (y1 + y2) / 2;
    return `M ${x1} ${y1} C ${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
  }
  const bend = Math.sign(x2 - x1) * Math.min(30, Math.abs(x2 - x1) / 2);
  return [
    `M ${x1} ${y1}`,
    `Q ${x1} ${y} ${x1 + bend} ${y}`,
    `L ${x2 - bend} ${y}`,
    `Q ${x2} ${y} ${x2} ${y2}`,
  ].join(' ');
}

function round(value: number): number {
  return Math.round(value * 2) / 2;
}
