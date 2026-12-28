import type { TreePayload } from '@family-tree/shared';
import { buildBlockForest } from './blocks.js';
import { type LayoutInput, type LayoutOptions, resolveOptions } from './options.js';
import { type PackedBlock, packForest } from './pack.js';
import type {
  ChildLink,
  ExtraParentLink,
  FamilyEdge,
  LayoutNode,
  LayoutResult,
  MarriageEdge,
  SamePersonLink,
} from './types.js';

/** 名前の下から出た線が、横へ曲がる前に、少なくともこれだけは下りる。 */
const LEAST_STEM = 9;
/** 人の上に渡す線（持ち上げた夫婦の線と、同じ人を結ぶ線）の、丸の上端からの高さと、重なるときの間隔。 */
const OVERHEAD = 13;
const OVERHEAD_STEP = 9;
/** 遠い相手への線を、本人の丸の肩から出すところ（中心からの距離）と、何本もあるときの間隔。 */
const SHOULDER = 17;
const SHOULDER_STEP = 6;
/** 縦線どうしがこれより近いと、1本に見える。 */
const BESIDE = 14;

interface PendingFamily {
  edge: FamilyEdge;
  generation: number;
}

/**
 * 家系図の座標を計算する（要件 8章）。
 * 同じ入力からは必ず同じ座標が出る（編集のたびに図が動かないため）。
 */
export function layoutTree(payload: TreePayload, input: LayoutInput = {}): LayoutResult {
  const started = now();
  const o = resolveOptions(input.options);
  let forest = buildBlockForest(payload, input);
  let packing = packForest(forest, o);
  // 差し込んでも置けない一族があれば、そこだけ分身に任せて、並べ直す。
  const unplaceable = new Set<string>();
  while (packing.stuck.length > 0) {
    for (const id of packing.stuck) unplaceable.add(id);
    forest = buildBlockForest(payload, input, unplaceable);
    packing = packForest(forest, o);
  }

  const nodes: LayoutNode[] = [];
  const marriages: MarriageEdge[] = [];
  const pending: PendingFamily[] = [];
  /** 本人から見て、間にほかの相手が入る夫婦の線と、本人の丸。 */
  const farFrom = new Map<string, string>();
  const unionOrigin = new Map<
    string,
    { x: number; generation: number; soloParentId: string | null }
  >();
  const nodeById = new Map<string, LayoutNode>();

  const emit = (packed: PackedBlock, originX: number): void => {
    const block = packed.block;
    for (let i = 0; i < block.slots.length; i++) {
      const slot = block.slots[i]!;
      if (slot.joint) continue; // つないだ先の一族のブロックが描く
      const node: LayoutNode = {
        id: slot.nodeId,
        personId: slot.personId,
        x: originX + packed.slotX[i]!,
        y: 0,
        generation: block.generation,
        blockId: block.id,
        slot: i,
        isGhost: slot.isGhost,
        primaryNodeId: slot.primaryNodeId,
        hasHiddenParents: forest.hiddenParents.has(slot.personId),
        hasHiddenChildren: forest.hiddenChildren.has(slot.personId),
        canHideParents: !slot.isGhost && forest.collapsible.has(slot.personId),
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    }

    // 幹の x。片親の線は、子の並びが横へずれていても、本人の真下から出す。
    const stemOf = (union: (typeof block.unions)[number]) =>
      originX +
      (union.single
        ? packed.slotX[union.leftSlot]!
        : (packed.unionStemX.get(union.unionId) ?? packed.anchorX));
    const soloParentOf = (union: (typeof block.unions)[number]) =>
      union.single ? block.slots[union.leftSlot]!.personId : null;

    for (const union of block.unions) {
      if (!union.single) {
        if (union.rightSlot - union.leftSlot > 1)
          farFrom.set(`${union.unionId}@${block.id}`, block.slots[block.anchorSlot]!.nodeId);
        marriages.push({
          id: `${union.unionId}@${block.id}`,
          unionId: union.unionId,
          aNodeId: block.slots[union.leftSlot]!.nodeId,
          bNodeId: block.slots[union.rightSlot]!.nodeId,
          x1: originX + packed.slotX[union.leftSlot]!,
          x2: originX + packed.slotX[union.rightSlot]!,
          y: 0,
          type: union.type,
          endReason: union.endReason ?? null,
          duplicate: union.duplicate,
          over: null,
          hops: [],
        });
      }
      if (!unionOrigin.has(union.unionId)) {
        unionOrigin.set(union.unionId, {
          x: stemOf(union),
          generation: block.generation,
          soloParentId: soloParentOf(union),
        });
      }
    }

    const childByBlockId = new Map(packed.children.map((c) => [c.packed.block.id, c]));
    for (const union of block.unions) {
      if (union.childBlockIds.length === 0) continue;
      const stemX = stemOf(union);
      const links: ChildLink[] = [];
      for (const childBlockId of union.childBlockIds) {
        const child = childByBlockId.get(childBlockId);
        if (!child) continue;
        const anchorNode = child.packed.block.slots[child.packed.block.anchorSlot]!;
        links.push({
          childNodeId: anchorNode.nodeId,
          childPersonId: anchorNode.personId,
          relation: union.childRelations[anchorNode.personId] ?? 'biological',
          x: originX + child.offset + child.packed.anchorX,
          topY: 0,
        });
      }
      if (links.length === 0) continue;
      const xs = links.map((l) => l.x);
      pending.push({
        generation: block.generation,
        edge: {
          id: `f-${union.unionId}@${block.id}`,
          unionId: union.unionId,
          originX: stemX,
          originY: 0,
          attachY: 0,
          soloParentId: soloParentOf(union),
          stemY: 0,
          childTopY: 0,
          left: Math.min(...xs, stemX),
          right: Math.max(...xs, stemX),
          lane: 0,
          links,
          hops: [],
        },
      });
    }

    for (const child of packed.children) emit(child.packed, originX + child.offset);
  };

  for (const root of packing.roots) emit(root.packed, root.offset);

  for (const marriage of marriages) {
    marriage.x1 = nodeById.get(marriage.aNodeId)?.x ?? marriage.x1;
    marriage.x2 = nodeById.get(marriage.bNodeId)?.x ?? marriage.x2;
  }
  const samePersonLinks = linkSamePerson(marriages, nodeById, o);
  const overhead = assignOverhead(nodes, marriages, samePersonLinks, nodeById, farFrom, o);

  assignLanes(pending, o);
  const labelBottom = (personId: string) => input.labelBottoms?.[personId] ?? o.nodeHeight;
  const { iconCenterY, rowTopY, laneTopY, generationY } = computeRows(
    nodes,
    pending,
    overhead.lanes,
    labelBottom,
    o,
  );
  /** 幹の始まり。片親なら名前の下から、夫婦ならその線から。 */
  const startOf = (generation: number, soloParentId: string | null) => {
    if (soloParentId === null) {
      const y = iconCenterY(generation);
      return { y, attachY: y };
    }
    const top = rowTopY(generation);
    return { y: top + labelBottom(soloParentId) + o.labelGap, attachY: top + o.iconDiameter };
  };

  for (const node of nodes) node.y = iconCenterY(node.generation);
  for (const marriage of marriages) {
    const generation = nodeById.get(marriage.aNodeId)?.generation ?? 0;
    marriage.y = iconCenterY(generation);
    if (marriage.over)
      marriage.over.y =
        rowTopY(generation) - OVERHEAD - overhead.laneOf.get(marriage.id)! * OVERHEAD_STEP;
  }
  for (const link of samePersonLinks) {
    const ghost = nodeById.get(link.ghostNodeId)!;
    const primary = nodeById.get(link.primaryNodeId)!;
    link.y1 += ghost.y;
    link.y2 += primary.y;
    link.y =
      rowTopY(Math.min(ghost.generation, primary.generation)) -
      OVERHEAD -
      overhead.laneOf.get(link.id)! * OVERHEAD_STEP;
  }
  const families: FamilyEdge[] = [];
  for (const item of pending) {
    const edge = item.edge;
    const start = startOf(item.generation, edge.soloParentId);
    edge.originY = start.y;
    edge.attachY = start.attachY;
    edge.stemY = laneTopY(item.generation) + edge.lane * o.laneStep;
    for (const link of edge.links) {
      link.topY = rowTopY(nodeById.get(link.childNodeId)!.generation);
      edge.childTopY = Math.max(edge.childTopY, link.topY);
    }
    families.push(edge);
  }
  // 夫婦の線を持ち上げたところから子へ下ろすときは、持ち上げた線から始める。
  const lifted = new Map(marriages.filter((m) => m.over).map((m) => [m.id, m.over!]));
  for (const { edge } of lifted.size > 0 ? pending : []) {
    const over = lifted.get(edge.id.slice(2));
    if (!over || edge.originX <= over.left || edge.originX >= over.right) continue;
    edge.originY = over.y;
    edge.attachY = over.y;
  }
  markCrossings(marriages, families);

  const extraParentLinks: ExtraParentLink[] = [];
  for (const link of forest.extraLinks) {
    const origin = unionOrigin.get(link.unionId);
    const childNodeId = forest.primaryNodeByPerson.get(link.childPersonId);
    const childNode = childNodeId ? nodeById.get(childNodeId) : undefined;
    if (!origin || !childNode) continue;
    const start = startOf(origin.generation, origin.soloParentId);
    extraParentLinks.push({
      id: `x-${link.unionId}-${link.childPersonId}`,
      unionId: link.unionId,
      childNodeId: childNode.id,
      relation: link.relation,
      fromX: origin.x,
      fromY: start.y,
      attachY: start.attachY,
      soloParentId: origin.soloParentId,
      toX: childNode.x,
      toY: childNode.y - o.iconDiameter / 2,
    });
  }

  const bounds = computeBounds(nodes, o);
  for (const marriage of marriages)
    if (marriage.over) bounds.minY = Math.min(bounds.minY, marriage.over.y);
  for (const link of samePersonLinks) bounds.minY = Math.min(bounds.minY, link.y);
  normalize(nodes, marriages, families, extraParentLinks, samePersonLinks, generationY, bounds);

  return {
    nodes,
    marriages,
    families,
    extraParentLinks,
    samePersonLinks,
    bounds: {
      minX: 0,
      minY: 0,
      maxX: bounds.maxX - bounds.minX,
      maxY: bounds.maxY - bounds.minY,
      width: bounds.maxX - bounds.minX,
      height: bounds.maxY - bounds.minY,
    },
    primaryNodeByPerson: Object.fromEntries(forest.primaryNodeByPerson),
    generationY,
    elapsedMs: now() - started,
  };
}

/**
 * 夫婦の片方が分身になっているところを、その人の本体と結ぶ。
 * 1組の夫婦は両方の家に描かれるので、子がぶら下がるほうの分身からだけ引く。
 */
function linkSamePerson(
  marriages: MarriageEdge[],
  nodeById: Map<string, LayoutNode>,
  o: LayoutOptions,
): SamePersonLink[] {
  const links: SamePersonLink[] = [];
  for (const marriage of marriages) {
    if (marriage.duplicate) continue;
    for (const id of [marriage.aNodeId, marriage.bNodeId]) {
      const ghost = nodeById.get(id);
      const primary = ghost?.primaryNodeId ? nodeById.get(ghost.primaryNodeId) : undefined;
      if (!ghost?.isGhost || !primary) continue;
      // 本体の真上には親からの線が来るので、丸の肩に付ける。
      const radius = o.iconDiameter / 2 + 4;
      const shoulder = radius * 0.6;
      const toward = Math.sign(primary.x - ghost.x) || 1;
      links.push({
        id: `s-${ghost.id}`,
        personId: ghost.personId,
        ghostNodeId: ghost.id,
        primaryNodeId: primary.id,
        x1: ghost.x + toward * shoulder,
        y1: -radius * 0.8,
        x2: primary.x - toward * shoulder,
        y2: -radius * 0.8,
        y: 0,
      });
    }
  }
  return links;
}

/** 人の上に渡す線の高さを決める。夫婦の線の間に人がいるなら、その人たちの上へ持ち上げる。 */
function assignOverhead(
  nodes: LayoutNode[],
  marriages: MarriageEdge[],
  links: SamePersonLink[],
  nodeById: Map<string, LayoutNode>,
  farFrom: Map<string, string>,
  o: LayoutOptions,
): { laneOf: Map<string, number>; lanes: Map<number, number> } {
  const rows = new Map<number, number[]>();
  for (const node of nodes) {
    const row = rows.get(node.generation);
    if (row) row.push(node.x);
    else rows.set(node.generation, [node.x]);
  }
  for (const xs of rows.values()) xs.sort((a, b) => a - b);

  const spans: { id: string; generation: number; left: number; right: number }[] = [];
  // 丸の縁から少し離して上げ下げする。すぐ手前には、子へ下りる線があるかもしれないので、離しすぎない。
  const margin = o.iconDiameter / 2 + 16;
  // 相手が何人もいる人からは、隣の相手への線と重ならないよう、丸の肩から上げる。遠い相手ほど内側から出す。
  const shoulders = new Map<string, number>();
  const reach = (marriage: MarriageEdge) => marriage.x2 - marriage.x1;
  for (const marriage of [...marriages].sort((a, b) => reach(a) - reach(b))) {
    const from = farFrom.get(marriage.id);
    if (!from) continue;
    const side = `${from} ${from === marriage.aNodeId ? 'R' : 'L'}`;
    const before = shoulders.get(side) ?? 0;
    shoulders.set(side, before + 1);
    shoulders.set(marriage.id, Math.max(SHOULDER_STEP, SHOULDER - before * SHOULDER_STEP));
  }
  for (const marriage of marriages) {
    const generation = nodeById.get(marriage.aNodeId)?.generation;
    const xs = generation === undefined ? undefined : rows.get(generation);
    if (generation === undefined || !xs) continue;
    const first = xs[lowerBound(xs, marriage.x1 + 1)];
    const last = xs[lowerBound(xs, marriage.x2 - 1) - 1];
    if (first === undefined || last === undefined || first > marriage.x2 - 1) continue;
    marriage.over = { left: first - margin, right: last + margin, y: 0 };
    const shoulder = shoulders.get(marriage.id);
    if (shoulder !== undefined) {
      if (farFrom.get(marriage.id) === marriage.aNodeId)
        marriage.over.left = marriage.x1 + shoulder;
      else marriage.over.right = marriage.x2 - shoulder;
    }
    spans.push({ id: marriage.id, generation, ...marriage.over });
  }
  const couples = spans.length;
  for (const link of links) {
    const ghost = nodeById.get(link.ghostNodeId)!;
    const primary = nodeById.get(link.primaryNodeId)!;
    spans.push({
      id: link.id,
      generation: Math.min(ghost.generation, primary.generation),
      left: Math.min(link.x1, link.x2),
      right: Math.max(link.x1, link.x2),
    });
  }

  // 短い線ほど下に置く。同じ人を結ぶ線は、夫婦の線より上に渡す。
  const order = spans.map((span, i) => ({ ...span, kind: i < couples ? 0 : 1 }));
  order.sort(
    (a, b) => a.kind - b.kind || a.right - a.left - (b.right - b.left) || (a.id < b.id ? -1 : 1),
  );
  const laneOf = new Map<string, number>();
  const lanes = new Map<number, number>();
  const taken = new Map<number, { left: number; right: number }[][]>();
  for (const { id, generation, left, right } of order) {
    const row = taken.get(generation) ?? [];
    taken.set(generation, row);
    let lane = 0;
    while (row[lane]?.some((other) => other.left < right + 8 && other.right > left - 8)) lane++;
    row[lane] = [...(row[lane] ?? []), { left, right }];
    laneOf.set(id, lane);
    lanes.set(generation, row.length);
  }
  return { laneOf, lanes };
}

/**
 * きょうだい横線が重ならないよう、区間の彩色でレーンを割り当てる
 * （要件 8章「左端でソートして貪欲法で十分」）。
 */
function assignLanes(pending: PendingFamily[], o: LayoutOptions): void {
  const byGeneration = new Map<number, PendingFamily[]>();
  for (const item of pending) {
    const list = byGeneration.get(item.generation);
    if (list) list.push(item);
    else byGeneration.set(item.generation, [item]);
  }
  for (const list of byGeneration.values()) {
    const horizontal = list
      .filter((item) => item.edge.right - item.edge.left > 0.5)
      .sort((a, b) => a.edge.left - b.edge.left || (a.edge.id < b.edge.id ? -1 : 1));
    // 子へ下りる線のすぐ横に、別の家の幹が来るなら、幹の家を上のレーンにする。逆だと、縦線が並んで重なる。
    const falls = horizontal
      .flatMap((item) => item.edge.links.map((link) => ({ x: link.x, item })))
      .sort((a, b) => a.x - b.x);
    const fallXs = falls.map((fall) => fall.x);
    const above = new Map<PendingFamily, PendingFamily[]>();
    for (const item of horizontal) {
      const { originX } = item.edge;
      for (let i = lowerBound(fallXs, originX - BESIDE); i < falls.length; i++) {
        const fall = falls[i]!;
        if (fall.x > originX + BESIDE) break;
        if (fall.item !== item) above.set(fall.item, [...(above.get(fall.item) ?? []), item]);
      }
    }
    const lanes: FamilyEdge[][] = [];
    const placed = new Set<PendingFamily>();
    const place = (item: PendingFamily): void => {
      if (placed.has(item)) return;
      placed.add(item);
      let lane = 0;
      for (const upper of above.get(item) ?? []) {
        place(upper);
        lane = Math.max(lane, upper.edge.lane + 1);
      }
      const { left, right } = item.edge;
      while (lanes[lane]?.some((e) => e.right + o.minGap > left && e.left < right + o.minGap))
        lane++;
      while (lanes.length <= lane) lanes.push([]);
      lanes[lane]!.push(item.edge);
      item.edge.lane = lane;
    };
    horizontal.forEach(place);
  }
}

function computeRows(
  nodes: LayoutNode[],
  pending: PendingFamily[],
  /** その段の人の上に渡す線の本数。 */
  overhead: Map<number, number>,
  labelBottom: (personId: string) => number,
  o: LayoutOptions,
): {
  iconCenterY: (generation: number) => number;
  rowTopY: (generation: number) => number;
  /** きょうだい横線の、一番上のレーンの y。 */
  laneTopY: (generation: number) => number;
  generationY: Record<number, number>;
} {
  let min = 0;
  let max = 0;
  for (const node of nodes) {
    if (node.generation < min) min = node.generation;
    if (node.generation > max) max = node.generation;
  }
  const maxLane = new Map<number, number>();
  for (const item of pending) {
    const current = maxLane.get(item.generation) ?? 0;
    if (item.edge.lane > current) maxLane.set(item.generation, item.edge.lane);
  }
  // 長い名前が何行にもなる行だけ、線が名前の下を通れるように下げる。
  const laneTops = new Map<number, number>();
  for (const node of nodes) {
    const needed = labelBottom(node.personId) + o.labelGap + LEAST_STEM;
    const current = laneTops.get(node.generation) ?? o.nodeHeight + o.laneOffset;
    laneTops.set(node.generation, Math.max(current, needed));
  }
  const tops = new Map<number, number>();
  let y = 0;
  for (let g = min; g <= max; g++) {
    tops.set(g, y);
    const lanes = maxLane.get(g) ?? 0;
    const over = overhead.get(g + 1) ?? 0;
    const room = over > 0 ? OVERHEAD + (over - 1) * OVERHEAD_STEP + 12 : 20;
    const gap = Math.max(o.rowGap, o.laneOffset + lanes * o.laneStep + room);
    y += (laneTops.get(g) ?? o.nodeHeight + o.laneOffset) - o.laneOffset + gap;
  }
  const rowTopY = (g: number) => tops.get(g) ?? 0;
  const laneTopY = (g: number) => rowTopY(g) + (laneTops.get(g) ?? o.nodeHeight + o.laneOffset);
  const iconCenterY = (g: number) => rowTopY(g) + o.iconDiameter / 2;
  const generationY: Record<number, number> = {};
  for (const g of tops.keys()) generationY[g] = iconCenterY(g);
  return { iconCenterY, rowTopY, laneTopY, generationY };
}

/** 交わりを探すときに、縦線を高さごとに分けておく幅。 */
const BAND = 120;

/**
 * 横線の上で、他の線をまたぐ位置を求める（要件 8章 ルール6「またぎ（小さな半円）」）。
 * どの世代のどの線かは見ずに、決まった座標だけで調べる。形が増えても、印の付け忘れが出ないようにするため。
 */
function markCrossings(marriages: MarriageEdge[], families: FamilyEdge[]): void {
  interface Vertical {
    x: number;
    top: number;
    bottom: number;
    owner: FamilyEdge | MarriageEdge;
  }
  const verticals: Vertical[] = [];
  for (const edge of families) {
    // 真下の子へは、幹と枝が1本につながる。分けて調べると、つなぎ目の高さの横線を見落とす。
    const trunk = { x: edge.originX, top: edge.originY, bottom: edge.stemY, owner: edge };
    verticals.push(trunk);
    for (const { x, topY } of edge.links) {
      if (Math.abs(x - trunk.x) <= 1) trunk.bottom = Math.max(trunk.bottom, topY);
      else verticals.push({ x, top: edge.stemY, bottom: topY, owner: edge });
    }
  }
  for (const edge of marriages) {
    const { y, over } = edge;
    if (over)
      for (const x of [over.left, over.right])
        verticals.push({ x, top: over.y, bottom: y, owner: edge });
  }

  const bands = new Map<number, { list: Vertical[]; xs: number[] }>();
  for (const line of verticals.sort((a, b) => a.x - b.x)) {
    for (let at = Math.floor(line.top / BAND); at <= Math.floor(line.bottom / BAND); at++) {
      const band = bands.get(at) ?? { list: [], xs: [] };
      band.list.push(line);
      band.xs.push(line.x);
      bands.set(at, band);
    }
  }
  const crossed = (owner: FamilyEdge | MarriageEdge, left: number, right: number, y: number) => {
    const hops: number[] = [];
    const band = bands.get(Math.floor(y / BAND));
    if (!band) return hops;
    for (let i = lowerBound(band.xs, left + 0.5); i < band.list.length; i++) {
      const line = band.list[i]!;
      if (line.x > right - 0.5) break;
      if (line.owner === owner || line.top >= y - 0.5 || line.bottom <= y + 0.5) continue;
      if (hops.at(-1) !== line.x) hops.push(line.x);
    }
    return hops;
  };
  for (const edge of families) edge.hops = crossed(edge, edge.left, edge.right, edge.stemY);
  for (const edge of marriages) {
    const { x1, x2, y, over } = edge;
    edge.hops = over
      ? [
          ...crossed(edge, x1, over.left, y),
          ...crossed(edge, over.left, over.right, over.y),
          ...crossed(edge, over.right, x2, y),
        ]
      : crossed(edge, x1, x2, y);
  }
}

function lowerBound(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid]! < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

function computeBounds(nodes: LayoutNode[], o: LayoutOptions) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    minX = Math.min(minX, node.x - o.nodeWidth / 2);
    maxX = Math.max(maxX, node.x + o.nodeWidth / 2);
    minY = Math.min(minY, node.y - o.iconDiameter / 2);
    maxY = Math.max(maxY, node.y - o.iconDiameter / 2 + o.nodeHeight);
  }
  if (!Number.isFinite(minX)) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return { minX, maxX, minY, maxY };
}

function normalize(
  nodes: LayoutNode[],
  marriages: MarriageEdge[],
  families: FamilyEdge[],
  extras: ExtraParentLink[],
  same: SamePersonLink[],
  generationY: Record<number, number>,
  bounds: { minX: number; minY: number },
): void {
  const dx = -bounds.minX;
  const dy = -bounds.minY;
  if (dx === 0 && dy === 0) return;
  for (const node of nodes) {
    node.x += dx;
    node.y += dy;
  }
  for (const marriage of marriages) {
    marriage.x1 += dx;
    marriage.x2 += dx;
    marriage.y += dy;
    marriage.hops = marriage.hops.map((x) => x + dx);
    if (marriage.over) {
      marriage.over.left += dx;
      marriage.over.right += dx;
      marriage.over.y += dy;
    }
  }
  for (const family of families) {
    family.originX += dx;
    family.left += dx;
    family.right += dx;
    family.originY += dy;
    family.attachY += dy;
    family.stemY += dy;
    family.childTopY += dy;
    family.hops = family.hops.map((x) => x + dx);
    for (const link of family.links) {
      link.x += dx;
      link.topY += dy;
    }
  }
  for (const link of same) {
    link.x1 += dx;
    link.x2 += dx;
    link.y1 += dy;
    link.y2 += dy;
    link.y += dy;
  }
  for (const extra of extras) {
    extra.fromX += dx;
    extra.toX += dx;
    extra.fromY += dy;
    extra.attachY += dy;
    extra.toY += dy;
  }
  for (const key of Object.keys(generationY)) {
    generationY[Number(key)] = (generationY[Number(key)] ?? 0) + dy;
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
