import type { TreePerson, TreeUnion } from '@family-tree/shared';

export type Side = 'L' | 'R';
export const opposite = (side: Side): Side => (side === 'L' ? 'R' : 'L');

/** 作りかけの家族ブロック。 */
export interface Proto {
  anchor: string;
  person: TreePerson;
  clan: Clan;
  /** 段（世代の行）。ふつうは親の1つ下。 */
  row: number;
  /** 子孫まで含めた、いちばん下の段。 */
  maxRow: number;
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
  /** 親が子より先に来る順。 */
  protos: Proto[];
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
  /**
   * 相手の一族を、この人のすぐ隣（きょうだいや、親の夫婦の線の内側）に差し込むときの、受け入れる側。
   * ないときは、両家を外側どうしでつなぐ。
   */
  host?: Proto;
  /** 間に別の一族が入る夫婦。子は夫婦の真ん中ではなく、子のぶら下がる人のそばに置く。 */
  near?: boolean;
}

/** 両方に親がいる（または相手が何人もいる）夫婦。 */
export interface Couple {
  union: TreeUnion;
  owner: Proto;
  partner: Proto;
  prefer: Side;
}

/** 差し込むときに、線をまたいでよい数。これより多いと、かえって読みにくいので分身に任せる。 */
const MOST_CROSSINGS = 12;

const sideFrom = (joint: Joint, clan: Clan): Side =>
  joint.owner.clan === clan ? joint.side : opposite(joint.side);
const protoIn = (joint: Joint, clan: Clan): Proto =>
  joint.owner.clan === clan ? joint.owner : joint.partner;
const otherClan = (joint: Joint, clan: Clan): Clan =>
  joint.owner.clan === clan ? joint.partner.clan : joint.owner.clan;
const guestClan = (joint: Joint): Clan | null =>
  joint.host ? otherClan(joint, joint.host.clan) : null;
export const jointRow = (joint: Joint): number => joint.owner.row;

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
  // 片側だけに並べると、遠い相手への線が、間の人をまたぐ。反対が空いているなら、古い1人をそちらへ置く。
  if (couples.length > 1 && (left.length === 0 || right.length === 0))
    [left, right] = [couples.slice(0, 1), couples.slice(1)];
  if (joined.R) [left, right] = [[...ended, ...ongoing], []];
  else if (joined.L) [left, right] = [[], [...ongoing, ...ended]];
  const groups = [joined.L, ...left, ...singles, ...right, joined.R].filter((g) => !!g);
  return { left, right, singles, joined, groups };
}

/**
 * 夫婦が必ず同じ段に来るように、全員の段を決める。同じ人の本体と分身も、これで同じ段になる。
 * まだつながりのない一族どうしなら、片方をまるごと上下に動かす（起点のいる側は動かさない）。
 * すでにつながっていて段が違うとき（おじと姪の結婚など）は、上にいるほうを、子孫ごと下げる。
 * 返すのは、つながりのある一族のまとまり。
 */
export function alignRows(
  clans: Clan[],
  couples: Couple[],
  fixed: Clan | undefined,
): Map<Clan, Clan[]> {
  const groupOf = new Map<Clan, Clan[]>(clans.map((clan) => [clan, [clan]]));
  const mates = new Map<Proto, Proto[]>();
  const meet = (a: Proto, b: Proto) => {
    mates.set(a, [...(mates.get(a) ?? []), b]);
    mates.set(b, [...(mates.get(b) ?? []), a]);
  };

  /** from を to の段まで下げる。to まで一緒に下がってしまう（自分の子孫との結婚など）なら、やめる。 */
  const lower = (from: Proto, to: Proto): boolean => {
    const before = new Map<Proto, number>();
    const queue: [Proto, number][] = [[from, to.row]];
    for (let head = 0; head < queue.length; head++) {
      const [proto, row] = queue[head]!;
      if (proto.row >= row) continue;
      if (proto === to) {
        for (const [moved, old] of before) moved.row = old;
        return false;
      }
      if (!before.has(proto)) before.set(proto, proto.row);
      proto.row = row;
      for (const mate of mates.get(proto) ?? []) queue.push([mate, row]);
      for (const { children } of proto.unions)
        for (const child of children) queue.push([child, row + 1]);
    }
    return true;
  };

  for (const { owner, partner } of couples) {
    const near = groupOf.get(owner.clan)!;
    const far = groupOf.get(partner.clan)!;
    if (near !== far) {
      const gap = owner.row - partner.row;
      const [shifted, by] = fixed && far.includes(fixed) ? [near, -gap] : [far, gap];
      if (by !== 0) for (const clan of shifted) for (const proto of clan.protos) proto.row += by;
      near.push(...far);
      for (const clan of far) groupOf.set(clan, near);
    } else if (owner.row !== partner.row) {
      const [upper, below] = owner.row < partner.row ? [owner, partner] : [partner, owner];
      if (!lower(upper, below)) continue;
    }
    meet(owner, partner);
  }

  for (const clan of clans) {
    for (const proto of clan.protos) proto.maxRow = proto.row;
    for (let i = clan.protos.length - 1; i > 0; i--) {
      const proto = clan.protos[i]!;
      const parent = proto.parent!.proto;
      parent.maxRow = Math.max(parent.maxRow, proto.maxRow);
    }
  }
  return groupOf;
}

/** joint の向こうに見える人たちの、上下の端の段。 */
interface Span {
  top: number;
  bottom: number;
}

/** clan から joint の向こうを見た範囲。同じ形のあいだは、覚えておいて使い回す。 */
function viewer(): (joint: Joint, clan: Clan) => Span {
  const seen = new Map<Joint, Map<Clan, Span>>();
  const look = (joint: Joint, clan: Clan): Span => {
    const known = seen.get(joint)?.get(clan);
    if (known) return known;
    const beyond = otherClan(joint, clan);
    const span = { top: beyond.root.row, bottom: beyond.root.maxRow };
    for (const next of beyond.joints) {
      if (next === joint) continue;
      const { top, bottom } = look(next, beyond);
      span.top = Math.min(span.top, top);
      span.bottom = Math.max(span.bottom, bottom);
    }
    const byClan = seen.get(joint) ?? new Map<Clan, Span>();
    byClan.set(clan, span);
    seen.set(joint, byClan);
    return span;
  };
  return look;
}
type Look = ReturnType<typeof viewer>;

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
function orderSiblings(clan: Clan, look: Look): { orders: Orders; moved: number } | null {
  // 差し込んだ一族は、受け入れた人の子孫と同じように場所を取る。
  const deepest = new Map<Proto, number>();
  for (const joint of clan.joints) {
    if (joint.host?.clan !== clan) continue;
    const { bottom } = look(joint, clan);
    for (let at: Proto | undefined = joint.host; at; at = at.parent?.proto)
      deepest.set(at, Math.max(deepest.get(at) ?? at.maxRow, bottom));
  }
  const bottomOf = (proto: Proto) => deepest.get(proto) ?? proto.maxRow;

  const before = new Map<ProtoUnion, [Proto, Proto][]>();
  for (const joint of clan.joints) {
    if (joint.host?.clan === clan) continue;
    const side = sideFrom(joint, clan);
    const row = protoIn(joint, clan).row;
    let child = protoIn(joint, clan);
    while (child.parent) {
      const { proto, union } = child.parent;
      const beside = proto.joints[side];
      if (beside?.host === proto && look(beside, clan).bottom >= row) return null;
      const { groups } = arrange(proto);
      const at = groups.indexOf(union);
      const outside = side === 'R' ? groups.slice(at + 1) : groups.slice(0, at);
      if (outside.some((group) => group.children.some((item) => bottomOf(item) >= row)))
        return null;
      const pairs = before.get(union) ?? [];
      for (const sibling of union.children) {
        if (sibling === child || bottomOf(sibling) < row) continue;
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
function staysClear(from: Clan, look: Look): boolean {
  for (const clan of connected(from)) {
    for (const side of ['L', 'R'] as const) {
      const joints = clan.joints
        .filter((joint) => joint.host?.clan !== clan && sideFrom(joint, clan) === side)
        .sort((a, b) => jointRow(a) - jointRow(b));
      // 差し込んだ一族は、受け入れた側を向くほうでは、それより下の段で、ほかの一族とつながない。
      if (joints.slice(0, -1).some((joint) => guestClan(joint) === clan)) return false;
      for (let i = 1; i < joints.length; i++) {
        if (look(joints[i - 1]!, clan).bottom >= jointRow(joints[i]!)) return false;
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

/** 並べ始める一族。差し込んだ一族には、必ず受け入れた側から着くようにする。決められないなら null。 */
export function entrance(from: Clan): Clan | null {
  const tried = new Set<Clan>();
  for (let start = from; !tried.has(start); ) {
    tried.add(start);
    let next: Clan | null = null;
    const queue: [Clan, Joint | null][] = [[start, null]];
    for (let head = 0; head < queue.length && !next; head++) {
      const [clan, via] = queue[head]!;
      for (const joint of clan.joints) {
        if (joint === via) continue;
        const beyond = otherClan(joint, clan);
        if (guestClan(joint) === clan) next = beyond;
        queue.push([beyond, joint]);
      }
    }
    if (!next) return start;
    start = next;
  }
  return null;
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
 * 差し込んだ一族の上を通る線が、その一族の線をまたぐ数。
 * 受け入れた人のきょうだいの横線と、先祖の夫婦の線（人の上は、持ち上げて通す）が通る。
 * 置き場所がないときは null。
 */
function crossings(joint: Joint, orders: Orders, look: Look): number | null {
  const host = joint.host!;
  const side = sideFrom(joint, host.clan);
  const { top } = look(joint, host.clan);
  /** その段の人へ、上から下りてくる線の束の数。 */
  const bundles = (row: number): number => {
    let count = 0;
    const queue: [Clan, Joint][] = [[otherClan(joint, host.clan), joint]];
    for (let head = 0; head < queue.length; head++) {
      const [clan, via] = queue[head]!;
      const parents = new Set<ProtoUnion>();
      for (const proto of clan.protos)
        if (proto.parent && proto.row >= row && proto.parent.proto.row < row)
          parents.add(proto.parent.union);
      count += parents.size;
      for (const next of clan.joints) if (next !== via) queue.push([otherClan(next, clan), next]);
    }
    return count;
  };
  let count = 0;
  for (let child = host; child.parent && child.row > top; child = child.parent.proto) {
    const { proto, union } = child.parent;
    const order = orders.get(union) ?? union.children;
    const at = order.indexOf(child);
    const siblings = side === 'R' ? order.slice(at + 1) : order.slice(0, at);
    if (siblings.length > 0) count += bundles(child.row);
    if (proto.row < top) break;
    // 別の相手との子が外側にいると、その相手との間に挟まってしまう。
    const { groups } = arrange(proto);
    const index = groups.indexOf(union);
    const outside = side === 'R' ? groups.slice(index + 1) : groups.slice(0, index);
    if (outside.some((group) => group.children.length > 0)) return null;
    if (proto.joints[side]) count += 1 + bundles(proto.row);
  }
  return count;
}

/**
 * 両方に親がいる夫婦を、上の世代から順に、分身なしでつないでいく。
 * まず両家を外側どうしでつなぎ、それでは線が交わる形なら、片方の一族を相手のすぐ隣に差し込む。
 * 同じ一族どうし（いとこ婚）や、どちらもできない形のときはつながず、分身に任せる。
 */
export function joinClans(couples: Couple[], unplaceable: ReadonlySet<string>): Joint[] {
  const joints: Joint[] = [];
  for (const { union, owner, partner, prefer } of couples) {
    if (owner.row !== partner.row) continue;
    if (connected(owner.clan).includes(partner.clan)) continue;

    /** つないでみて、置けるなら、ずれの大きさを返す。 */
    const attempt = (joint: Joint): { moved: number; crossed: number } | null => {
      if (owner.joints[joint.side] || partner.joints[opposite(joint.side)]) return null;
      attach(joint);
      try {
        // 左右の両方でつなぐ人に、ほかの相手や子がいると、置く場所がない。
        const crowded = [owner, partner].some((proto) => {
          if (!proto.joints.L || !proto.joints.R) return false;
          const { left, right, singles } = arrange(proto);
          return left.length + right.length + singles.length > 0;
        });
        if (crowded) return null;
        const look = viewer();
        const mine = orderSiblings(owner.clan, look);
        const theirs = mine && orderSiblings(partner.clan, look);
        if (!mine || !theirs || !staysClear(owner.clan, look)) return null;
        const crossed = joint.host
          ? crossings(joint, joint.host === owner ? mine.orders : theirs.orders, look)
          : 0;
        if (crossed === null || crossed > MOST_CROSSINGS) return null;
        if (!entrance(owner.clan)) return null;
        return { moved: mine.moved + theirs.moved, crossed };
      } finally {
        detach(joint);
      }
    };

    const sides = [prefer, opposite(prefer)];
    let best: { joint: Joint; cost: number } | null = null;
    const consider = (joint: Joint) => {
      const found = attempt(joint);
      const cost = found && found.moved * 2 + found.crossed;
      if (cost !== null && (!best || cost < best.cost)) best = { joint, cost };
    };
    for (const side of sides) consider({ union, owner, partner, side });
    if (!best && !unplaceable.has(union.id)) {
      const size = (clan: Clan) => connected(clan).reduce((sum, c) => sum + c.protos.length, 0);
      const hosts = size(partner.clan) > size(owner.clan) ? [partner, owner] : [owner, partner];
      for (const host of hosts)
        for (const side of sides) consider({ union, owner, partner, side, host });
    }
    if (!best) continue;
    const { joint } = best as { joint: Joint };
    attach(joint);
    joints.push(joint);
  }

  // 差し込んだ一族をまたぐ夫婦と、差し込んだ夫婦は、子を片方のそばに置く。真ん中に置くと、遠くなりすぎる。
  for (const joint of joints) {
    if (!joint.host) continue;
    joint.near = true;
    const side = sideFrom(joint, joint.host.clan);
    for (let at = joint.host.parent?.proto; at; at = at.parent?.proto)
      if (at.joints[side]) at.joints[side].near = true;
  }
  return joints;
}

/** 決まったきょうだいの順を、ブロックに書き込む。 */
export function applySiblingOrder(clan: Clan): void {
  for (const [union, order] of orderSiblings(clan, viewer())?.orders ?? []) union.children = order;
}
