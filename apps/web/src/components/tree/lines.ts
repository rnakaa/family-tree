import type {
  ChildLink,
  FamilyEdge,
  LayoutResult,
  MarriageEdge,
  SamePersonLink,
} from '@family-tree/tree-layout';

const CORNER = 10;
/** 他の家の線をまたぐ半円の、ふつうの大きさ。 */
const HOP = 6;
const SMALLEST_HOP = 3;

/** これより縮めると、半円は線の太さに埋もれて「つながった点」に見える。 */
const GAP_ZOOM = 0.3;

/** 他の家の線との交わり方。半円でまたぐか、横線を短く切るか。 */
export interface Hop {
  shape: 'arc' | 'gap';
  /** 半円の半径。切るときは、すき間の幅の半分。 */
  size: number;
}

const ARC: Hop = { shape: 'arc', size: HOP };

/**
 * 拡大率に合わせた、またぐ印。縮めても、画面で見分けられる大きさを保つ。
 * 半円は、隣のレーン（14px 上）に届かないところまで。もっと遠くでは、横線を切って見せる。
 */
export const hopFor = (zoom: number): Hop =>
  zoom < GAP_ZOOM
    ? { shape: 'gap', size: 3 / zoom }
    : { shape: 'arc', size: Math.min(11, Math.max(HOP, 5 / zoom)) };

export interface FamilyPaths {
  /** 幹と、きょうだいの横線。 */
  spine: string;
  /** 子ごとの枝。養子・継子は破線にする。 */
  branches: { key: string; d: string; dashed: boolean }[];
}

/**
 * 婚姻線の中間から子へ下ろす線を組み立てる（要件 8章「線の形」）。
 * 曲がり角は半径10pxの角丸、交差箇所は小さな半円でまたぐ（遠目では横線を切る）。
 */
export function familyPaths(edge: FamilyEdge, hop = ARC): FamilyPaths {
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
  parts.push(across(left + radius, right - radius, stemY, hops, hop));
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

/**
 * 横線。他の家族の線をまたぐところは小さな半円にして、つながっていないことを示す。
 * 右から左へも引ける。曲がり角や隣の半円が近いときは、省かずに、入る大きさまで縮める。
 */
function across(from: number, to: number, y: number, hops: number[], hop: Hop): string {
  const way = to < from ? -1 : 1;
  const inside = hops.filter((x) => (x - from) * way > 0 && (to - x) * way > 0);
  inside.sort((a, b) => (a - b) * way);
  const parts: string[] = [];
  inside.forEach((x, i) => {
    const before = inside[i - 1];
    const after = inside[i + 1];
    const room = Math.min(
      before === undefined ? Math.abs(x - from) : Math.abs(x - before) / 2,
      after === undefined ? Math.abs(to - x) : Math.abs(after - x) / 2,
    );
    // 切るときは、すき間どうしの間にも線が残るようにする。
    const most = hop.shape === 'gap' ? room * 0.7 : room;
    const r = Math.max(SMALLEST_HOP, Math.min(hop.size, most));
    const end = `${x + way * r} ${y}`;
    parts.push(`L ${x - way * r} ${y}`);
    parts.push(hop.shape === 'gap' ? `M ${end}` : `A ${r} ${r} 0 0 ${way > 0 ? 1 : 0} ${end}`);
  });
  parts.push(`L ${to} ${y}`);
  return parts.join(' ');
}

/** 親の線の真ん中から、子1人までの道。 */
export function childPath(edge: FamilyEdge, link: ChildLink, hop = ARC): string {
  const { originX, originY, stemY } = edge;
  const dx = link.x - originX;
  if (Math.abs(dx) < 1) return `M ${originX} ${originY} L ${originX} ${link.topY}`;
  const side = Math.sign(dx);
  const isEnd = round(link.x) === round(edge.left) || round(link.x) === round(edge.right);
  const radius = isEnd ? Math.min(CORNER, (edge.right - edge.left) / 2, Math.abs(dx)) : 0;
  return [
    `M ${originX} ${originY} L ${originX} ${stemY}`,
    across(originX, link.x - side * radius, stemY, edge.hops, hop),
    `Q ${link.x} ${stemY} ${link.x} ${stemY + radius}`,
    `L ${link.x} ${link.topY}`,
  ].join(' ');
}

/**
 * 婚姻線。隣り合わない相手は下にずらして、間のアイコンを避ける。
 * 間に別の家族が入るときは、その人たちの上へ、なだらかに持ち上げる。
 */
export function marriagePath(edge: MarriageEdge, iconRadius: number, hop = ARC): string {
  // 円のふちにぴたりと付ける。離すと切れて見え、詰めすぎると円に食い込む。
  const gap = iconRadius;
  if (edge.over) {
    const { left, right, y } = edge.over;
    const bend = 16;
    return [
      `M ${edge.x1 + gap} ${edge.y}`,
      across(edge.x1 + gap, left - bend, edge.y, edge.hops, hop),
      `Q ${left} ${edge.y} ${left} ${edge.y - bend}`,
      `L ${left} ${y + bend}`,
      `Q ${left} ${y} ${left + bend} ${y}`,
      across(left + bend, right - bend, y, edge.hops, hop),
      `Q ${right} ${y} ${right} ${y + bend}`,
      `L ${right} ${edge.y - bend}`,
      `Q ${right} ${edge.y} ${right + bend} ${edge.y}`,
      across(right + bend, edge.x2 - gap, edge.y, edge.hops, hop),
    ].join(' ');
  }
  if (edge.drop === 0) {
    return `M ${edge.x1 + gap} ${edge.y} ${across(edge.x1 + gap, edge.x2 - gap, edge.y, edge.hops, hop)}`;
  }
  const top = edge.y - edge.drop;
  const radius = 8;
  return [
    `M ${edge.x1} ${top + gap}`,
    `L ${edge.x1} ${edge.y - radius}`,
    `Q ${edge.x1} ${edge.y} ${edge.x1 + radius} ${edge.y}`,
    across(edge.x1 + radius, edge.x2 - radius, edge.y, edge.hops, hop),
    `Q ${edge.x2} ${edge.y} ${edge.x2} ${edge.y - radius}`,
    `L ${edge.x2} ${top + gap}`,
  ].join(' ');
}

/** 自分へつながる道にある夫婦の線。自分か先祖が、子として下がっている夫婦だけ。 */
export function ownMarriages(
  layout: Pick<LayoutResult, 'families' | 'marriages'>,
  ownNodeIds: Set<string> | null,
): Set<string> {
  if (!ownNodeIds) return new Set();
  const unions = new Set(
    layout.families
      .filter((edge) => edge.links.some((link) => ownNodeIds.has(link.childNodeId)))
      .map((edge) => edge.unionId),
  );
  // 分身の側にもう一度出る線は、子が下がっていないので光らせない。
  return new Set(
    layout.marriages
      .filter((edge) => !edge.duplicate && unions.has(edge.unionId))
      .map((edge) => edge.id),
  );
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
