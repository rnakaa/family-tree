import type { Block, BlockForest, BlockJoint, BlockUnion } from './blocks.js';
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
  // つないだ相手との間は、両家がぶつからない広さまで空ける（packForest が決める）。
  const slotDistance = (i: number) =>
    (block.slots[i]!.joint ?? block.slots[i - 1]!.joint)?.gap ?? o.nodeWidth + o.spouseGap;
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
    if (i > 0) slotX[i] = slotX[i - 1]! + slotDistance(i);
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

  block.slots.forEach((slot, i) => {
    if (slot.joint) slot.joint.gap = Math.abs(slotX[i]! - slotX[block.anchorSlot]!);
  });

  const contour: Contour = new Map();
  const own = slotX.filter((_, i) => !block.slots[i]!.joint);
  contour.set(block.generation, {
    left: own[0]! - o.nodeWidth / 2,
    right: own[own.length - 1]! + o.nodeWidth / 2,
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

/** 横に並べ終えた、いくつかの一族のまとまり。 */
interface Placed {
  roots: { packed: PackedBlock; offset: number }[];
  /** 行ごとの左右の端。行と行の間（x.5）には、親子の線の端が入る。 */
  contour: Contour;
  /** ブロックID → 本人の中心の x。 */
  anchorX: Map<string, number>;
}

function placeRoot(forest: BlockForest, rootId: string, o: LayoutOptions): Placed {
  const packed = packBlock(forest, forest.blocks.get(rootId)!, o);
  const contour: Contour = new Map();
  mergeContour(contour, packed.contour, 0);
  const anchorX = new Map<string, number>();
  const walk = (item: PackedBlock, origin: number) => {
    anchorX.set(item.block.id, origin + item.anchorX);
    const childX = new Map(
      item.children.map((c) => [c.packed.block.id, origin + c.offset + c.packed.anchorX]),
    );
    for (const union of item.block.unions) {
      if (union.childBlockIds.length === 0) continue;
      const xs = [
        origin + (item.unionStemX.get(union.unionId) ?? item.anchorX),
        ...union.childBlockIds.map((id) => childX.get(id)!),
      ];
      const line = { left: Math.min(...xs), right: Math.max(...xs) };
      mergeContour(contour, new Map([[item.block.generation + 0.5, line]]), 0);
    }
    for (const child of item.children) walk(child.packed, origin + child.offset);
  };
  walk(packed, 0);
  return { roots: [{ packed, offset: 0 }], contour, anchorX };
}

/** left の右に right を置くとき、どの行でもぶつからない最小のずらし量。 */
function clearShift(left: Contour, right: Contour, o: LayoutOptions): number {
  let shift = Number.NEGATIVE_INFINITY;
  for (const [row, extent] of right) {
    const other = left.get(row);
    if (other) shift = Math.max(shift, other.right + o.minGap - extent.left);
  }
  return shift;
}

function mergePlaced(into: Placed, from: Placed, shift: number): void {
  for (const { packed, offset } of from.roots) into.roots.push({ packed, offset: offset + shift });
  for (const [id, x] of from.anchorX) into.anchorX.set(id, x + shift);
  mergeContour(into.contour, from.contour, shift);
}

/** 夫婦の線でつながった一族を、起点の一族から順に、左右へ付けていく。 */
function placeComponent(forest: BlockForest, rootIds: string[], o: LayoutOptions): Placed {
  if (rootIds.length === 1) return placeRoot(forest, rootIds[0]!, o);

  const clanOf = new Map<string, string>();
  for (const id of rootIds) {
    const walk = (blockId: string) => {
      clanOf.set(blockId, id);
      for (const union of forest.blocks.get(blockId)!.unions) union.childBlockIds.forEach(walk);
    };
    walk(id);
  }
  const jointsOf = new Map<string, BlockJoint[]>(rootIds.map((id) => [id, []]));
  for (const joint of forest.joints) {
    if (!clanOf.has(joint.ownerBlockId)) continue;
    jointsOf.get(clanOf.get(joint.ownerBlockId)!)!.push(joint);
    jointsOf.get(clanOf.get(joint.partnerBlockId)!)!.push(joint);
    joint.gap = o.nodeWidth + o.spouseGap;
  }
  // 上の世代でつながる一族ほど、内側に置く。
  const rowOf = (joint: BlockJoint) => forest.blocks.get(joint.ownerBlockId)!.generation;
  for (const list of jointsOf.values()) list.sort((a, b) => rowOf(a) - rowOf(b));

  let widened = false;
  const assemble = (rootId: string, entry: BlockJoint | null): Placed => {
    const placed = placeRoot(forest, rootId, o);
    for (const joint of jointsOf.get(rootId)!) {
      if (joint === entry) continue;
      const mine = clanOf.get(joint.ownerBlockId) === rootId;
      const [here, there] = mine
        ? [joint.ownerBlockId, joint.partnerBlockId]
        : [joint.partnerBlockId, joint.ownerBlockId];
      const other = assemble(clanOf.get(there)!, joint);
      const onRight = mine === (joint.side === 'R');
      const hereX = placed.anchorX.get(here)!;
      const thereX = other.anchorX.get(there)!;
      const shift = onRight
        ? Math.max(hereX + joint.gap - thereX, clearShift(placed.contour, other.contour, o))
        : Math.min(hereX - joint.gap - thereX, -clearShift(other.contour, placed.contour, o));
      const actual = Math.abs(thereX + shift - hereX);
      if (actual > joint.gap + 0.25) {
        joint.gap = actual;
        widened = true;
      }
      mergePlaced(placed, other, shift);
    }
    return placed;
  };

  // 両家を離すと、子を夫婦の真ん中へ寄せ直すぶん、また少し広がる。落ち着くまで繰り返す。
  let result = assemble(rootIds[0]!, null);
  for (let i = 0; widened && i < 24; i++) {
    widened = false;
    result = assemble(rootIds[0]!, null);
  }
  return result;
}

/** つながりのないまとまりどうしを、横に並べる。 */
export function packForest(
  forest: BlockForest,
  o: LayoutOptions,
): { packed: PackedBlock; offset: number }[] {
  const all: Placed = { roots: [], contour: new Map(), anchorX: new Map() };
  for (const rootIds of forest.components) {
    const placed = placeComponent(forest, rootIds, o);
    const shift = clearShift(all.contour, placed.contour, o);
    mergePlaced(all, placed, Number.isFinite(shift) ? shift : 0);
  }
  return all.roots;
}
