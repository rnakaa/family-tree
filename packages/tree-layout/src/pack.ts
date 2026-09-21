import type { Block, BlockForest, BlockUnion } from './blocks.js';
import type { LayoutOptions } from './options.js';

export interface Extent {
  left: number;
  right: number;
}

/** 世代ごとの左右の輪郭。部分木をぶつからない最小距離まで詰めるのに使う。 */
export type Contour = Map<number, Extent>;

export function mergeContour(into: Contour, from: Contour, shift: number): void {
  for (const [gen, extent] of from) {
    const current = into.get(gen);
    const left = extent.left + shift;
    const right = extent.right + shift;
    if (current) {
      if (left < current.left) current.left = left;
      if (right > current.right) current.right = right;
    } else {
      into.set(gen, { left, right });
    }
  }
}

export function contourBounds(contour: Contour): Extent {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const extent of contour.values()) {
    if (extent.left < left) left = extent.left;
    if (extent.right > right) right = extent.right;
  }
  return { left, right };
}

export interface PackedBlock {
  block: Block;
  /** スロット中心の x（このブロックのローカル座標。スロット0が原点）。 */
  slotX: number[];
  anchorX: number;
  contour: Contour;
  /** 子ブロックと、このローカル座標系での原点ずらし量。 */
  children: { packed: PackedBlock; offset: number }[];
  /** UnionID → 婚姻線の中間点（ローカル x）。 */
  unionMidX: Map<string, number>;
  /** UnionID → 子の幹を下ろす x（中央寄せできなかったときだけ中間点とずれる）。 */
  unionStemX: Map<string, number>;
}

interface Group {
  /** 子ブロックの並び（グループのローカル座標、先頭の原点が0）。 */
  members: { packed: PackedBlock; offset: number }[];
  contour: Contour;
  /** 要件 8章 ルール5 の「中央」。奇数なら真ん中の子、偶数なら真ん中2人の中間。 */
  center: number;
  left: number;
  right: number;
}

/** きょうだいの部分木を、輪郭にぶつからない最小距離で左から詰める。 */
function packRow(list: PackedBlock[], o: LayoutOptions): Group {
  const members: { packed: PackedBlock; offset: number }[] = [];
  const contour: Contour = new Map();
  for (const packed of list) {
    let shift = 0;
    if (contour.size > 0) {
      let needed = Number.NEGATIVE_INFINITY;
      for (const [gen, extent] of packed.contour) {
        const acc = contour.get(gen);
        if (!acc) continue;
        const candidate = acc.right + o.minGap - extent.left;
        if (candidate > needed) needed = candidate;
      }
      if (needed > Number.NEGATIVE_INFINITY) shift = needed;
    }
    members.push({ packed, offset: shift });
    mergeContour(contour, packed.contour, shift);
  }

  const anchors = members.map((m) => m.offset + m.packed.anchorX);
  const n = anchors.length;
  const center =
    n === 0 ? 0 : n % 2 === 1 ? anchors[(n - 1) / 2]! : (anchors[n / 2 - 1]! + anchors[n / 2]!) / 2;
  const bounds = contourBounds(contour);
  return { members, contour, center, left: bounds.left, right: bounds.right };
}

/**
 * 1つのブロックとその子孫を配置する。
 * スロットを左から順に置き、子グループが重なるときだけスロットの間隔を広げる
 * （要件 8章 ルール5「ずらさざるを得ないときだけ横にずらす」）。
 */
export function packBlock(forest: BlockForest, block: Block, o: LayoutOptions): PackedBlock {
  const groups = new Map<string, Group>();
  for (const union of block.unions) {
    if (union.childBlockIds.length === 0) continue;
    const children = union.childBlockIds.map((id) => packBlock(forest, forest.blocks.get(id)!, o));
    groups.set(union.unionId, packRow(children, o));
  }

  const slotCount = block.slots.length;
  const minSlotDistance = o.nodeWidth + o.spouseGap;
  const slotX = new Array<number>(slotCount).fill(0);
  const unionsByRightSlot = new Map<number, BlockUnion[]>();
  for (const union of block.unions) {
    const list = unionsByRightSlot.get(union.rightSlot);
    if (list) list.push(union);
    else unionsByRightSlot.set(union.rightSlot, [union]);
  }
  for (const list of unionsByRightSlot.values()) list.sort((a, b) => a.leftSlot - b.leftSlot);

  const unionMidX = new Map<string, number>();
  const unionStemX = new Map<string, number>();
  const groupShift = new Map<string, number>();
  let previousGroupRight = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < slotCount; i++) {
    if (i > 0) slotX[i] = slotX[i - 1]! + minSlotDistance;
    for (const union of unionsByRightSlot.get(i) ?? []) {
      let mid = union.single ? slotX[union.leftSlot]! : (slotX[union.leftSlot]! + slotX[i]!) / 2;
      const group = groups.get(union.unionId);
      if (group) {
        const leftReach = group.center - group.left;
        const rightReach = group.right - group.center;
        const minimumMid =
          previousGroupRight === Number.NEGATIVE_INFINITY
            ? mid
            : Math.max(mid, previousGroupRight + o.groupGap + leftReach);
        if (minimumMid > mid && !union.single && union.leftSlot !== i) {
          // 配偶者どうしを離して、子グループの中央を中間点の真下に保つ。
          slotX[i] = 2 * minimumMid - slotX[union.leftSlot]!;
          mid = minimumMid;
        }
        const stem = Math.max(mid, minimumMid);
        groupShift.set(union.unionId, stem - group.center);
        previousGroupRight = stem + rightReach;
        unionStemX.set(union.unionId, stem);
      } else {
        unionStemX.set(union.unionId, mid);
      }
      unionMidX.set(union.unionId, mid);
    }
  }

  const contour: Contour = new Map();
  contour.set(block.generation, {
    left: slotX[0]! - o.nodeWidth / 2,
    right: slotX[slotCount - 1]! + o.nodeWidth / 2,
  });
  const children: PackedBlock['children'] = [];
  for (const union of block.unions) {
    const group = groups.get(union.unionId);
    if (!group) continue;
    const shift = groupShift.get(union.unionId) ?? 0;
    mergeContour(contour, group.contour, shift);
    for (const member of group.members) {
      children.push({ packed: member.packed, offset: member.offset + shift });
    }
  }

  return {
    block,
    slotX,
    anchorX: slotX[block.anchorSlot]!,
    contour,
    children,
    unionMidX,
    unionStemX,
  };
}

/** 複数のルート木を横に並べる。 */
export function packForest(
  forest: BlockForest,
  o: LayoutOptions,
): { packed: PackedBlock; offset: number }[] {
  const roots = forest.rootBlockIds.map((id) => packBlock(forest, forest.blocks.get(id)!, o));
  const group = packRow(roots, o);
  return group.members;
}
