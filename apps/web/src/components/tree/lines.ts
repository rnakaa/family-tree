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
  /** 子ごとの枝。実子でも養子でも、同じ線にする（人の関係に上下を付けない）。 */
  branches: { key: string; d: string }[];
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
 * 婚姻線。間に別の人が入るときは、その人たちの上へ、なだらかに持ち上げる。
 * 相手が何人もいる人からは、丸の肩から上げる（隣の相手への線と重ならないように）。
 */
export function marriagePath(edge: MarriageEdge, iconRadius: number, hop = ARC): string {
  // 円のふちにぴたりと付ける。離すと切れて見え、詰めすぎると円に食い込む。
  const gap = iconRadius;
  const { x1, x2, y: base, hops } = edge;
  if (!edge.over) return `M ${x1 + gap} ${base} ${across(x1 + gap, x2 - gap, base, hops, hop)}`;
  const { left, right, y } = edge.over;
  const bend = 16;
  /** 丸の中から出る線の、ふちの高さ。 */
  const rim = (dx: number) => base - Math.sqrt(gap * gap - dx * dx);
  const start =
    left < x1 + gap
      ? [`M ${left} ${rim(left - x1)}`]
      : [
          `M ${x1 + gap} ${base}`,
          across(x1 + gap, left - bend, base, hops, hop),
          `Q ${left} ${base} ${left} ${base - bend}`,
        ];
  const end =
    right > x2 - gap
      ? [`L ${right} ${rim(x2 - right)}`]
      : [
          `L ${right} ${base - bend}`,
          `Q ${right} ${base} ${right + bend} ${base}`,
          across(right + bend, x2 - gap, base, hops, hop),
        ];
  return [
    ...start,
    `L ${left} ${y + bend}`,
    `Q ${left} ${y} ${left + bend} ${y}`,
    across(left + bend, right - bend, y, hops, hop),
    `Q ${right} ${y} ${right} ${y + bend}`,
    ...end,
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

/** 離婚を示す、線の上の斜め2本線。大きさは図の座標（縮めたぶん、大きくしてある）。 */
export interface DivorceMark {
  x: number;
  y: number;
  height: number;
  stroke: number;
  /** 2本の斜め線。 */
  d: string;
}

/**
 * 離婚の印の場所と大きさ。どの拡大率でも、画面で見える大きさを保つ。
 * 夫婦の線の真ん中、子への線が下りるところに置く。左右どちらかに寄せると、片方の親と子の縁が
 * 切れたように見えるため。線は切らず、その上に重ねる。
 */
export function divorceMark(
  edge: MarriageEdge,
  /** 子へ下りる線の上端。子がいなければ null。 */
  stem: { x: number; y: number } | null,
  zoom: number,
): DivorceMark {
  const { over } = edge;
  const x = stem?.x ?? (edge.x1 + edge.x2) / 2;
  const y = stem?.y ?? (over && x > over.left && x < over.right ? over.y : edge.y);
  const height = Math.max(26, 12 / zoom);
  const lean = height * 0.17;
  const apart = height * 0.16;
  const d = [-apart, apart]
    .map((at) => `M ${x + at - lean} ${y + height / 2} L ${x + at + lean} ${y - height / 2}`)
    .join(' ');
  return { x, y, height, stroke: Math.max(3, 1.8 / zoom), d };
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
