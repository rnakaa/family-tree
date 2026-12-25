import type { TreePerson, TreeUnion } from '@family-tree/shared';

export type Side = 'L' | 'R';
export const opposite = (side: Side): Side => (side === 'L' ? 'R' : 'L');

/** 作りかけの家族ブロック。 */
export interface Proto {
  anchor: string;
  person: TreePerson;
  clan: Clan;
  /** 一族の始祖から数えた段。 */
  depth: number;
  /** 子孫まで含めた、いちばん下の段。 */
  maxDepth: number;
  parent?: { proto: Proto; union: ProtoUnion };
  unions: ProtoUnion[];
  joints: Partial<Record<Side, Joint>>;
}

export interface ProtoUnion {
  union: TreeUnion;
  partner: string | null;
  /** 相手の側のブロックに子がぶら下がる（こちらには線だけを描く）。 */
  duplicate: boolean;
  children: Proto[];
}

/** 始祖の夫婦と、その子孫のまとまり。 */
export interface Clan {
  root: Proto;
  /** 始祖の世代。 */
  offset: number;
  joints: Joint[];
}

/** 両方に親がいる夫婦。一族どうしを、分身を作らずに夫婦の線でつなぐ。 */
export interface Joint {
  union: TreeUnion;
  /** 子がぶら下がる側。 */
  owner: Proto;
  partner: Proto;
  /** owner から見て、相手を左右どちらに置くか。 */
  side: Side;
}

const sideFrom = (joint: Joint, clan: Clan): Side =>
  joint.owner.clan === clan ? joint.side : opposite(joint.side);
const protoIn = (joint: Joint, clan: Clan): Proto =>
  joint.owner.clan === clan ? joint.owner : joint.partner;
const otherClan = (joint: Joint, clan: Clan): Clan =>
  joint.owner.clan === clan ? joint.partner.clan : joint.owner.clan;
export const jointRow = (joint: Joint): number => joint.owner.clan.offset + joint.owner.depth;

/** ブロックの中の並び。つないだ相手がいる側は空けておき、ほかの相手は反対側に置く。 */
export function arrange(proto: Proto): {
  left: ProtoUnion[];
  right: ProtoUnion[];
  singles: ProtoUnion[];
  joined: Partial<Record<Side, ProtoUnion>>;
  /** 子のまとまりの、左からの順。 */
  groups: ProtoUnion[];
} {
  const joined: Partial<Record<Side, ProtoUnion>> = {};
  const rest = proto.unions.filter((item) => {
    for (const side of ['L', 'R'] as const) {
      if (proto.joints[side]?.union.id !== item.union.id) continue;
      joined[side] = item;
      return false;
    }
    return true;
  });
  const couples = rest.filter((item) => item.partner);
  const singles = rest.filter((item) => !item.partner);
  const ended = couples.filter((item) => item.union.endReason);
  const ongoing = couples.filter((item) => !item.union.endReason);
  let left = ended;
  let right = ongoing;
  if (joined.R) [left, right] = [[...ended, ...ongoing], []];
  else if (joined.L) [left, right] = [[], [...ongoing, ...ended]];
  const groups = [joined.L, ...left, ...singles, ...right, joined.R].filter((g) => !!g);
  return { left, right, singles, joined, groups };
}

const depthOf = (item: ProtoUnion): number =>
  item.children.reduce((max, child) => Math.max(max, child.maxDepth), Number.NEGATIVE_INFINITY);

/** 2人の生まれた順が、日付か手動の順で分かっている（登録順しか手がかりがないのとは区別する）。 */
const birthKnown = (a: Proto, b: Proto): boolean =>
  (a.person.birthSort != null && b.person.birthSort != null) ||
  (a.person.birthOrder != null && b.person.birthOrder != null);

type Orders = Map<ProtoUnion, Proto[]>;

/**
 * つなぐ人が、その行より下で一族のいちばん端に来るように、きょうだいの順を決める。
 * 動かすのは、間に挟まってしまうきょうだいだけ。端に出せないなら null。
 * moved は、分かっている生まれ順と逆になった組の数。
 */
function orderSiblings(clan: Clan): { orders: Orders; moved: number } | null {
  const before = new Map<ProtoUnion, [Proto, Proto][]>();
  for (const joint of clan.joints) {
    const side = sideFrom(joint, clan);
    const row = protoIn(joint, clan).depth;
    let child = protoIn(joint, clan);
    while (child.parent) {
      const { proto, union } = child.parent;
      const { groups } = arrange(proto);
      const at = groups.indexOf(union);
      const outside = side === 'R' ? groups.slice(at + 1) : groups.slice(0, at);
      if (outside.some((group) => depthOf(group) >= row)) return null;
      const pairs = before.get(union) ?? [];
      for (const sibling of union.children) {
        if (sibling === child || sibling.maxDepth < row) continue;
        pairs.push(side === 'R' ? [sibling, child] : [child, sibling]);
      }
      before.set(union, pairs);
      child = proto;
    }
  }

  const orders: Orders = new Map();
  let moved = 0;
  for (const [union, pairs] of before) {
    const rest = [...union.children];
    const order: Proto[] = [];
    while (rest.length > 0) {
      const at = rest.findIndex(
        (item) => !pairs.some(([first, then]) => then === item && rest.includes(first)),
      );
      if (at < 0) return null;
      moved += rest.slice(0, at).filter((item) => birthKnown(item, rest[at]!)).length;
      order.push(...rest.splice(at, 1));
    }
    orders.set(union, order);
  }
  return { orders, moved };
}

/** つながった一族全体で、夫婦の線の間に誰も挟まらないかを確かめる。 */
function staysClear(from: Clan): boolean {
  const reached = new Map<Joint, Map<Clan, number>>();
  /** clan から joint の向こうに見える、いちばん下の行。 */
  const reach = (joint: Joint, clan: Clan): number => {
    const known = reached.get(joint)?.get(clan);
    if (known !== undefined) return known;
    const beyond = otherClan(joint, clan);
    let row = beyond.offset + beyond.root.maxDepth;
    for (const next of beyond.joints) if (next !== joint) row = Math.max(row, reach(next, beyond));
    const byClan = reached.get(joint) ?? new Map<Clan, number>();
    byClan.set(clan, row);
    reached.set(joint, byClan);
    return row;
  };
  for (const clan of connected(from)) {
    for (const side of ['L', 'R'] as const) {
      const joints = clan.joints
        .filter((joint) => sideFrom(joint, clan) === side)
        .sort((a, b) => jointRow(a) - jointRow(b));
      for (let i = 1; i < joints.length; i++) {
        if (reach(joints[i - 1]!, clan) >= jointRow(joints[i]!)) return false;
      }
    }
  }
  return true;
}

/** 夫婦の線でつながっている一族。 */
export function connected(from: Clan): Clan[] {
  const found = new Set([from]);
  for (const clan of found) for (const joint of clan.joints) found.add(otherClan(joint, clan));
  return [...found];
}

function attach(joint: Joint): void {
  joint.owner.joints[joint.side] = joint;
  joint.partner.joints[opposite(joint.side)] = joint;
  joint.owner.clan.joints.push(joint);
  joint.partner.clan.joints.push(joint);
}

function detach(joint: Joint): void {
  delete joint.owner.joints[joint.side];
  delete joint.partner.joints[opposite(joint.side)];
  joint.owner.clan.joints.pop();
  joint.partner.clan.joints.pop();
}

/**
 * 両方に親がいる夫婦を、上の世代から順に、分身なしでつないでいく。
 * 同じ一族どうし（いとこ婚）や、つなぐと線が必ず交わる形のときはつながず、分身に任せる。
 */
export function joinClans(
  candidates: { union: TreeUnion; owner: Proto; partner: Proto; prefer: Side }[],
  fixed: Clan | undefined,
): Joint[] {
  const joints: Joint[] = [];
  for (const { union, owner, partner, prefer } of candidates) {
    const near = connected(owner.clan);
    if (near.includes(partner.clan)) continue;
    // 夫婦は同じ行に並べる。起点のいる側は動かさない。
    const far = connected(partner.clan);
    const gap = owner.clan.offset + owner.depth - (partner.clan.offset + partner.depth);
    const [shifted, by] = fixed && far.includes(fixed) ? [near, -gap] : [far, gap];
    for (const clan of shifted) clan.offset += by;

    let best: { joint: Joint; moved: number } | null = null;
    for (const side of [prefer, opposite(prefer)]) {
      if (owner.joints[side] || partner.joints[opposite(side)]) continue;
      const joint: Joint = { union, owner, partner, side };
      attach(joint);
      // 左右の両方でつなぐ人に、ほかの相手や子がいると、置く場所がない。
      const crowded = [owner, partner].some((proto) => {
        if (!proto.joints.L || !proto.joints.R) return false;
        const { left, right, singles } = arrange(proto);
        return left.length + right.length + singles.length > 0;
      });
      const mine = crowded ? null : orderSiblings(owner.clan);
      const theirs = mine && orderSiblings(partner.clan);
      if (mine && theirs && staysClear(owner.clan)) {
        const moved = mine.moved + theirs.moved;
        if (!best || moved < best.moved) best = { joint, moved };
      }
      detach(joint);
    }
    if (best) {
      attach(best.joint);
      joints.push(best.joint);
    } else {
      for (const clan of shifted) clan.offset -= by;
    }
  }
  return joints;
}

/** 決まったきょうだいの順を、ブロックに書き込む。 */
export function applySiblingOrder(clan: Clan): void {
  for (const [union, order] of orderSiblings(clan)?.orders ?? []) union.children = order;
}
