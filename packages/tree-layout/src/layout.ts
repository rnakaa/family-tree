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
} from './types.js';

/** 名前の下から出た線が、横へ曲がる前に、少なくともこれだけは下りる。 */
const LEAST_STEM = 9;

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
  const forest = buildBlockForest(payload, input);

  const nodes: LayoutNode[] = [];
  const marriages: MarriageEdge[] = [];
  const pending: PendingFamily[] = [];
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
        const span = union.rightSlot - union.leftSlot;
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
          // 隣り合わない相手（2人目以降の元配偶者など）は線を下にずらしてアイコンを避ける。
          drop: span <= 1 ? 0 : o.iconDiameter / 2 + 12 + (span - 2) * 10,
          duplicate: union.duplicate,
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

  for (const root of packForest(forest, o)) emit(root.packed, root.offset);

  assignLanes(pending, o);
  const labelBottom = (personId: string) => input.labelBottoms?.[personId] ?? o.nodeHeight;
  const { iconCenterY, rowTopY, laneTopY, generationY } = computeRows(
    nodes,
    pending,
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
    const node = nodeById.get(marriage.aNodeId);
    marriage.y = iconCenterY(node?.generation ?? 0) + marriage.drop;
    marriage.x1 = node?.x ?? marriage.x1;
    marriage.x2 = nodeById.get(marriage.bNodeId)?.x ?? marriage.x2;
  }
  const families: FamilyEdge[] = [];
  for (const item of pending) {
    const edge = item.edge;
    const start = startOf(item.generation, edge.soloParentId);
    edge.originY = start.y;
    edge.attachY = start.attachY;
    edge.stemY = laneTopY(item.generation) + edge.lane * o.laneStep;
    edge.childTopY = rowTopY(item.generation + 1);
    families.push(edge);
  }
  computeHops(pending, families);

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
  normalize(nodes, marriages, families, extraParentLinks, generationY, bounds);

  return {
    nodes,
    marriages,
    families,
    extraParentLinks,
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
    const laneRight: number[] = [];
    for (const item of horizontal) {
      let lane = 0;
      while (lane < laneRight.length && laneRight[lane]! + o.minGap > item.edge.left) lane++;
      laneRight[lane] = item.edge.right;
      item.edge.lane = lane;
    }
  }
}

function computeRows(
  nodes: LayoutNode[],
  pending: PendingFamily[],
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
    const gap = Math.max(o.rowGap, o.laneOffset + lanes * o.laneStep + 20);
    y += (laneTops.get(g) ?? o.nodeHeight + o.laneOffset) - o.laneOffset + gap;
  }
  const rowTopY = (g: number) => tops.get(g) ?? 0;
  const laneTopY = (g: number) => rowTopY(g) + (laneTops.get(g) ?? o.nodeHeight + o.laneOffset);
  const iconCenterY = (g: number) => rowTopY(g) + o.iconDiameter / 2;
  const generationY: Record<number, number> = {};
  for (const g of tops.keys()) generationY[g] = iconCenterY(g);
  return { iconCenterY, rowTopY, laneTopY, generationY };
}

/**
 * 横線の上で他の線をまたぐ位置を求める（要件 8章 ルール6「またぎ（小さな半円）」）。
 */
function computeHops(pending: PendingFamily[], families: FamilyEdge[]): void {
  interface Vertical {
    x: number;
    top: number;
    bottom: number;
    familyId: string;
  }
  const byGeneration = new Map<number, { lines: FamilyEdge[]; verticals: Vertical[] }>();
  for (let i = 0; i < pending.length; i++) {
    const item = pending[i]!;
    const edge = families[i]!;
    let band = byGeneration.get(item.generation);
    if (!band) {
      band = { lines: [], verticals: [] };
      byGeneration.set(item.generation, band);
    }
    band.lines.push(edge);
    band.verticals.push({
      x: edge.originX,
      top: edge.originY,
      bottom: edge.stemY,
      familyId: edge.id,
    });
    for (const link of edge.links) {
      band.verticals.push({
        x: link.x,
        top: edge.stemY,
        bottom: edge.childTopY,
        familyId: edge.id,
      });
    }
  }

  for (const band of byGeneration.values()) {
    if (band.lines.length < 2) continue;
    band.verticals.sort((a, b) => a.x - b.x);
    const xs = band.verticals.map((v) => v.x);
    for (const line of band.lines) {
      if (line.right - line.left <= 0.5) continue;
      const hops: number[] = [];
      for (let i = lowerBound(xs, line.left); i < band.verticals.length; i++) {
        const vertical = band.verticals[i]!;
        if (vertical.x > line.right) break;
        if (vertical.familyId === line.id) continue;
        if (vertical.top < line.stemY - 0.5 && vertical.bottom > line.stemY + 0.5)
          hops.push(vertical.x);
      }
      if (hops.length > 0) line.hops = [...new Set(hops)].sort((a, b) => a - b);
    }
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
    for (const link of family.links) link.x += dx;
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
