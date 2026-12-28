import type { Block, BlockForest, BlockJoint, BlockUnion } from './blocks.js';
import { opposite, type Side } from './joints.js';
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
  /** 夫婦のすぐ隣に差し込んだ、相手の一族（子孫のところに差し込んだものも含む）。 */
  guests: Guest[];
}

interface Guest {
  joint: BlockJoint;
  /** 受け入れた人から見た側。 */
  side: Side;
  placed: Placed;
  offset: number;
}

/** 差し込む一族を、組み立てて返す。 */
type Assemble = (joint: BlockJoint) => { placed: Placed; anchorX: number };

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
export function packBlock(
  forest: BlockForest,
  block: Block,
  o: LayoutOptions,
  assemble: Assemble,
): PackedBlock {
  const groups = new Map<string, Group>();
  for (const union of block.unions) {
    if (union.childBlockIds.length === 0) continue;
    const children = union.childBlockIds.map((id) =>
      packBlock(forest, forest.blocks.get(id)!, o, assemble),
    );
    groups.set(union.unionId, packRow(children, o));
  }

  const slotCount = block.slots.length;
  // つないだ相手との間は、両家がぶつからない広さまで空ける（packForest が決める）。
  const slotDistance = (i: number) =>
    (block.slots[i]!.joint ?? block.slots[i - 1]!.joint)?.gap ?? o.nodeWidth + o.spouseGap;
  const slotX = new Array<number>(slotCount).fill(0);
  // 子は、相手と、その内側の隣の人との間に下げる。本人から遠い相手の子が、間の人の下に来ないようにする。
  const unionsAt = new Map<number, BlockUnion[]>();
  for (const union of block.unions) {
    const outer = union.leftSlot < block.anchorSlot;
    const at = outer ? union.leftSlot + 1 : union.rightSlot;
    const list = unionsAt.get(at);
    if (list) list.push(union);
    else unionsAt.set(at, [union]);
  }
  for (const list of unionsAt.values()) list.sort((a, b) => a.leftSlot - b.leftSlot);

  const unionMidX = new Map<string, number>();
  const unionStemX = new Map<string, number>();
  const groupShift = new Map<string, number>();
  let previousGroupRight = Number.NEGATIVE_INFINITY;
  const halfCouple = (o.nodeWidth + o.spouseGap) / 2;

  for (let i = 0; i < slotCount; i++) {
    if (i > 0) slotX[i] = slotX[i - 1]! + slotDistance(i);
    for (const union of unionsAt.get(i) ?? []) {
      const joint = (block.slots[i]!.joint ?? block.slots[union.leftSlot]!.joint)?.near;
      const near = !union.single && joint;
      let mid = union.single ? slotX[union.leftSlot]! : (slotX[i - 1]! + slotX[i]!) / 2;
      if (near) mid = i === block.anchorSlot ? slotX[i]! - halfCouple : slotX[i - 1]! + halfCouple;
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
          slotX[i] = near
            ? Math.max(slotX[i]!, minimumMid + halfCouple)
            : 2 * minimumMid - slotX[i - 1]!;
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
  const self = { left: own[0]! - o.nodeWidth / 2, right: own[own.length - 1]! + o.nodeWidth / 2 };
  contour.set(block.generation, { ...self });
  // 親より何段も下に出る人（段をそろえるために下げた人）へは、途中の段に線の通り道を空ける。
  const parentRow = block.parent && forest.blocks.get(block.parent.blockId)!.generation;
  const anchorX = slotX[block.anchorSlot]!;
  const passing = { left: anchorX, right: anchorX };
  for (let row = (parentRow ?? block.generation) + 1; row < block.generation; row++)
    contour.set(row, { ...passing });
  const children: PackedBlock['children'] = [];
  const guests: Guest[] = [];
  for (const union of block.unions) {
    const group = groups.get(union.unionId);
    if (!group) continue;
    const shift = groupShift.get(union.unionId) ?? 0;
    mergeContour(contour, group.contour, shift);
    for (const member of group.members) {
      const offset = member.offset + shift;
      children.push({ packed: member.packed, offset });
      for (const guest of member.packed.guests)
        guests.push({ ...guest, offset: guest.offset + offset });
    }
  }

  // 子孫のところに差し込んだ一族が、この夫婦の丸や、子へ下りる線と重なるなら、離す。
  if (guests.length > 0) {
    for (const union of block.unions) {
      const stem = unionStemX.get(union.unionId)!;
      if (!groups.has(union.unionId)) continue;
      self.left = Math.min(self.left, stem);
      self.right = Math.max(self.right, stem);
    }
    for (const { joint, side, placed, offset } of guests) {
      // この夫婦と、この人へ上から下りてくる線の、いちばん重なっている段を見る。
      let clash: { toRight: number; toLeft: number; right: boolean } | null = null;
      for (let at = (parentRow ?? block.generation - 1) + 1; at <= block.generation; at++) {
        const row = placed.contour.get(at);
        if (!row) continue;
        const mine = at === block.generation ? self : passing;
        const toRight = mine.right + o.minGap - (row.left + offset);
        const toLeft = row.right + offset + o.minGap - mine.left;
        if (toRight <= 0.25 || toLeft <= 0.25) continue;
        const right = row.left + row.right + offset * 2 >= mine.left + mine.right;
        if (!clash || Math.min(toRight, toLeft) > Math.min(clash.toRight, clash.toLeft))
          clash = { toRight, toLeft, right };
      }
      if (!clash) continue;
      const { toRight, toLeft } = clash;
      // 近いほうへ離す。親は子の真ん中に来るので、一緒に動いて離れないことがある。そのときは反対へ、
      // 半分しか離れないこともあるので、2回目からは多めに離す。
      const last = joint.tried.get(block.id);
      let right = last?.right ?? clash.right;
      if (last && (right ? toRight : toLeft) > last.need - 1) right = !right;
      const need = right ? toRight : toLeft;
      const push = need * (last?.right === right ? 2 : 1);
      joint.tried.set(block.id, { right, need });
      if (right === (side === 'R')) joint.gap += push;
      else joint.pad += push;
      joint.pushes++;
    }
  }

  // 相手の一族を、この人のすぐ隣に差し込む。
  for (const joint of forest.jointsByHost.get(block.id) ?? []) {
    const x = insert(joint);
    const slot = block.slots.findIndex((item) => item.joint === joint);
    if (slot >= 0) slotX[slot] = x;
  }

  function insert(joint: BlockJoint): number {
    const side = joint.ownerBlockId === block.id ? joint.side : opposite(joint.side);
    const { placed, anchorX: guestX } = assemble(joint);
    const at = anchorX;
    const offset =
      side === 'R'
        ? Math.max(at + joint.gap - guestX, clearShift(contour, placed.contour, o))
        : Math.min(at - joint.gap - guestX, -clearShift(placed.contour, contour, o));
    mergeContour(contour, placed.contour, offset);
    const row = placed.contour.get(block.generation)!;
    const pad = { left: row.left + offset, right: row.right + offset };
    if (side === 'R') pad.right += joint.pad;
    else pad.left -= joint.pad;
    mergeContour(contour, new Map([[block.generation, pad]]), 0);
    guests.push({ joint, side, placed, offset });
    return guestX + offset;
  }

  return {
    block,
    slotX,
    anchorX,
    contour,
    children,
    unionMidX,
    unionStemX,
    guests,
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

function placeRoot(
  forest: BlockForest,
  rootId: string,
  o: LayoutOptions,
  assemble: Assemble,
): Placed {
  const packed = packBlock(forest, forest.blocks.get(rootId)!, o, assemble);
  const contour: Contour = new Map();
  mergeContour(contour, packed.contour, 0);
  const anchorX = new Map<string, number>();
  const walk = (item: PackedBlock, origin: number) => {
    anchorX.set(item.block.id, origin + item.anchorX);
    const childX = new Map(
      item.children.map((c) => [c.packed.block.id, origin + c.offset + c.packed.anchorX]),
    );
    for (const c of item.children) {
      const x = childX.get(c.packed.block.id)!;
      for (let row = item.block.generation + 1; row < c.packed.block.generation; row++)
        mergeContour(contour, new Map([[row + 0.5, { left: x, right: x }]]), 0);
    }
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
  const result: Placed = { roots: [{ packed, offset: 0 }], contour, anchorX };
  for (const { placed, offset } of packed.guests) mergePlaced(result, placed, offset);
  return result;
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

const noGuests: Assemble = () => {
  throw new Error('差し込む一族がないはずのまとまり');
};

/** これだけ離し直しても重なるなら、その形には置けない。 */
const MOST_PUSHES = 16;

/** 夫婦の線でつながった一族を、起点の一族から順に、左右へ付けていく。 */
function placeComponent(forest: BlockForest, rootIds: string[], o: LayoutOptions): Placed {
  if (rootIds.length === 1) return placeRoot(forest, rootIds[0]!, o, noGuests);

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
    if (!joint.hostBlockId) {
      jointsOf.get(clanOf.get(joint.ownerBlockId)!)!.push(joint);
      jointsOf.get(clanOf.get(joint.partnerBlockId)!)!.push(joint);
    }
    joint.gap = o.nodeWidth + o.spouseGap;
  }
  // 上の世代でつながる一族ほど、内側に置く。
  const rowOf = (joint: BlockJoint) => forest.blocks.get(joint.ownerBlockId)!.generation;
  for (const list of jointsOf.values()) list.sort((a, b) => rowOf(a) - rowOf(b));

  let widened = false;
  const assemble = (rootId: string, entry: BlockJoint | null): Placed => {
    const placed = placeRoot(forest, rootId, o, guest);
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
  const guest: Assemble = (joint) => {
    const there =
      joint.hostBlockId === joint.ownerBlockId ? joint.partnerBlockId : joint.ownerBlockId;
    const placed = assemble(clanOf.get(there)!, joint);
    return { placed, anchorX: placed.anchorX.get(there)! };
  };
  const hosted = forest.joints.filter(
    (joint) => joint.hostBlockId && clanOf.has(joint.hostBlockId),
  );
  /** 重なりをほどくために、差し込んだ一族を離し直した回数。 */
  const pushed = () => hosted.reduce((sum, joint) => sum + joint.pushes, 0);

  // 両家を離すと、子を夫婦の真ん中へ寄せ直すぶん、また少し広がる。落ち着くまで繰り返す。
  let result = assemble(rootIds[0]!, null);
  for (let i = 0, before = 0; (widened || pushed() > before) && i < 60; i++) {
    widened = false;
    before = pushed();
    if (hosted.some((joint) => joint.pushes > MOST_PUSHES)) break;
    result = assemble(rootIds[0]!, null);
  }
  return result;
}

/**
 * まとまりどうしを、横に並べる。分身でつながるまとまりは、同じ人どうしが近くなるほうへ置き、
 * つながりのない家族は、右へ足していく。
 */
export function packForest(
  forest: BlockForest,
  o: LayoutOptions,
): { roots: { packed: PackedBlock; offset: number }[]; stuck: string[] } {
  const all: Placed = { roots: [], contour: new Map(), anchorX: new Map() };
  for (const rootIds of forest.components) {
    const placed = placeComponent(forest, rootIds, o);
    const right = clearShift(all.contour, placed.contour, o);
    const left = -clearShift(placed.contour, all.contour, o);
    /** この置き方で、同じ人どうしがどれだけ離れるか。 */
    const apart = (shift: number) => {
      let sum = 0;
      for (const { ownerBlockId, partnerBlockId } of forest.apart) {
        for (const [near, far] of [
          [ownerBlockId, partnerBlockId],
          [partnerBlockId, ownerBlockId],
        ] as const) {
          const from = all.anchorX.get(near);
          const to = placed.anchorX.get(far);
          if (from !== undefined && to !== undefined) sum += Math.abs(to + shift - from);
        }
      }
      return sum;
    };
    const shift = apart(left) < apart(right) ? left : right;
    mergePlaced(all, placed, Number.isFinite(shift) ? shift : 0);
  }
  return {
    roots: all.roots,
    stuck: forest.joints.filter((j) => j.pushes > MOST_PUSHES).map((j) => j.unionId),
  };
}
