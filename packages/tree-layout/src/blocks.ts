import type {
  ChildRelation,
  TreePayload,
  TreePerson,
  TreeUnion,
  UnionEndReason,
  UnionType,
} from '@family-tree/shared';
import {
  alignRows,
  applySiblingOrder,
  arrange,
  type Clan,
  type Couple,
  connected,
  entrance,
  joinClans,
  type Proto,
  type ProtoUnion,
  type Side,
} from './joints.js';
import type { LayoutInput } from './options.js';
import { buildGraph, computeVisible, partnerOf } from './visible.js';

export interface BlockSlot {
  nodeId: string;
  personId: string;
  isGhost: boolean;
  primaryNodeId?: string;
  /** 相手は、つないだ先の一族のブロックに描く。ここは場所を空けておくだけ。 */
  joint?: BlockJoint;
}

export interface BlockUnion {
  unionId: string;
  type: UnionType;
  endReason?: UnionEndReason | null;
  /** 左側のスロット番号。 */
  leftSlot: number;
  /** 右側のスロット番号。片親のUnionでは leftSlot と同じ。 */
  rightSlot: number;
  single: boolean;
  /** 同じUnionを別ブロックでも描くときの複製。子はぶら下げない。 */
  duplicate: boolean;
  childBlockIds: string[];
  childRelations: Record<string, ChildRelation>;
}

export interface Block {
  id: string;
  anchorPersonId: string;
  anchorSlot: number;
  generation: number;
  slots: BlockSlot[];
  unions: BlockUnion[];
  /** 親ブロックとそのUnion。ルートなら undefined。 */
  parent?: { blockId: string; unionId: string };
}

/** 夫婦の線でつないだ2つの一族。 */
export interface BlockJoint {
  unionId: string;
  /** 子がぶら下がる側のブロック。 */
  ownerBlockId: string;
  partnerBlockId: string;
  /** owner から見た、相手の側。 */
  side: Side;
  /** 夫婦の間隔（アイコンの中心どうし）。配置のときに、両家がぶつからないところまで広げる。 */
  gap: number;
  /** 子を、夫婦の真ん中ではなく、owner のそばに置く。 */
  near: boolean;
  /** 相手の一族をすぐ隣に差し込むとき、受け入れる側のブロック。 */
  hostBlockId?: string;
  /** 差し込んだ一族の、外側に足すすき間（受け入れた側の親と重ならないように、配置のときに広げる）。 */
  pad: number;
  /** 重なりをほどくために広げた回数と、重なった夫婦のブロックごとの、前に離した向きと量。 */
  pushes: number;
  tried: Map<string, { right: boolean; need: number }>;
}

export interface BlockForest {
  blocks: Map<string, Block>;
  /** つながった一族ごとの、始祖のブロック。左から並べる順。 */
  components: string[][];
  joints: BlockJoint[];
  /** 相手の一族を差し込むブロックごとの、差し込む一族。 */
  jointsByHost: Map<string, BlockJoint[]>;
  /** 分身でつながる夫婦の、それぞれのブロック。 */
  apart: { ownerBlockId: string; partnerBlockId: string }[];
  /** 人物ID → 本体ノードID。 */
  primaryNodeByPerson: Map<string, string>;
  /** 親側を畳んでいる人物。 */
  hiddenParents: Set<string>;
  /** 子孫を畳んでいる人物。 */
  hiddenChildren: Set<string>;
  /** 親側を畳める人物。 */
  collapsible: Set<string>;
  /** 構造木に載せられなかった親子関係（養子縁組など）。 */
  extraLinks: { unionId: string; childPersonId: string; relation: ChildRelation }[];
}

/** 子の並べ替え：生年月日 → 手動の出生順 → 登録順（要件 8章 ルール4）。 */
export function compareChildren(
  a: { person: TreePerson; position: number },
  b: { person: TreePerson; position: number },
): number {
  const as = a.person.birthSort ?? null;
  const bs = b.person.birthSort ?? null;
  if (as !== null && bs !== null && as !== bs) return as - bs;
  if (as !== null && bs === null) return -1;
  if (as === null && bs !== null) return 1;
  const ao = a.person.birthOrder ?? null;
  const bo = b.person.birthOrder ?? null;
  if (ao !== null && bo !== null && ao !== bo) return ao - bo;
  if (ao !== null && bo === null) return -1;
  if (ao === null && bo !== null) return 1;
  if (a.position !== b.position) return a.position - b.position;
  return a.person.id < b.person.id ? -1 : 1;
}

/** 婚姻の並べ替え：終わった婚姻を左（古い順）、続いている婚姻を右（古い順）。 */
function compareUnionsForSlots(a: TreeUnion, b: TreeUnion): number {
  const aEnded = a.endReason ? 1 : 0;
  const bEnded = b.endReason ? 1 : 0;
  if (aEnded !== bEnded) return bEnded - aEnded; // 終わった方を先（＝左）に
  const as = a.startSort ?? Number.POSITIVE_INFINITY;
  const bs = b.startSort ?? Number.POSITIVE_INFINITY;
  if (as !== bs) return as - bs;
  return a.id < b.id ? -1 : 1;
}

/** 家族ブロックの森を作る（要件 8章「家族ブロック」）。 */
export function buildBlockForest(
  payload: TreePayload,
  input: LayoutInput,
  /** 相手の一族を差し込んでも置けなかった夫婦。分身に任せる。 */
  unplaceable: ReadonlySet<string> = new Set(),
): BlockForest {
  const graph = buildGraph(payload);
  const { visible, generation, start, hiddenParents, hiddenChildren, collapsible } = computeVisible(
    payload,
    graph,
    input,
  );
  const blocks = new Map<string, Block>();
  const primaryNodeByPerson = new Map<string, string>();
  const extraLinks: BlockForest['extraLinks'] = [];

  const visibleUnions = (list: TreeUnion[] | undefined): TreeUnion[] =>
    (list ?? []).filter(
      (u) =>
        (!u.partnerAId || visible.has(u.partnerAId)) &&
        (!u.partnerBId || visible.has(u.partnerBId)),
    );
  const unionsOf = new Map<string, TreeUnion[]>();
  for (const id of visible) {
    unionsOf.set(id, visibleUnions(graph.partnerUnions.get(id)).sort(compareUnionsForSlots));
  }

  /** その人物が「子」として構造木にぶら下がるUnion。 */
  const structuralParentUnion = new Map<string, TreeUnion>();
  for (const personId of visible) {
    const relationIn = (u: TreeUnion): ChildRelation =>
      u.children.find((c) => c.personId === personId)?.relation ?? 'biological';
    const rank = (u: TreeUnion) => (relationIn(u) === 'biological' ? 0 : 1);
    const [chosen, ...others] = visibleUnions(graph.childUnions.get(personId)).sort(
      (a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1),
    );
    if (!chosen) continue;
    structuralParentUnion.set(personId, chosen);
    for (const other of others) {
      extraLinks.push({ unionId: other.id, childPersonId: personId, relation: relationIn(other) });
    }
  }

  // 親がいる人と、相手が2人以上いる人は、自分のブロックを持つ。
  // それ以外の人は、相手のブロックに配偶者として入るだけ。
  const hasBlock = (id: string) =>
    structuralParentUnion.has(id) || (unionsOf.get(id)?.length ?? 0) > 1;

  /** 起点の人とその子孫。両方に親がいる夫婦の子は、なるべくこちらの側にぶら下げる。 */
  const mainLine = new Set<string>(start ? [start] : []);
  for (const id of mainLine) {
    for (const union of unionsOf.get(id) ?? []) {
      for (const child of union.children)
        if (visible.has(child.personId)) mainLine.add(child.personId);
    }
  }
  const isMale = (id: string) => graph.personById.get(id)!.gender === 'male';
  /** 子をぶら下げる側の人。 */
  const ownerOf = (union: TreeUnion): string => {
    const a = union.partnerAId ?? union.partnerBId!;
    const b = partnerOf(union, a);
    if (!b) return a;
    if (hasBlock(a) !== hasBlock(b)) return hasBlock(a) ? a : b;
    if (mainLine.has(a) !== mainLine.has(b)) return mainLine.has(a) ? a : b;
    return isMale(b) && !isMale(a) ? b : a;
  };

  const protoByAnchor = new Map<string, Proto>();
  const createProto = (anchor: string, clan: Clan, parent?: Proto['parent']): Proto => {
    const row = parent ? parent.proto.row + 1 : (generation.get(anchor) ?? 0);
    const person = graph.personById.get(anchor)!;
    const proto: Proto = {
      anchor,
      person,
      clan,
      row,
      maxRow: row,
      parent,
      unions: [],
      joints: {},
    };
    protoByAnchor.set(anchor, proto);
    clan.protos.push(proto);
    for (const union of unionsOf.get(anchor) ?? []) {
      const partner = partnerOf(union, anchor);
      const duplicate = !!partner && hasBlock(partner) && ownerOf(union) !== anchor;
      const item: ProtoUnion = { union, partner, duplicate, children: [] };
      proto.unions.push(item);
      if (duplicate) continue;
      const children = union.children
        .filter(
          (c) =>
            structuralParentUnion.get(c.personId)?.id === union.id &&
            !protoByAnchor.has(c.personId),
        )
        .map((c) => ({ person: graph.personById.get(c.personId)!, position: c.position }))
        .sort(compareChildren);
      for (const { person } of children) {
        item.children.push(createProto(person.id, clan, { proto, union: item }));
      }
    }
    return proto;
  };

  // 始祖を選ぶ：親が見えていない人。夫婦だけなら、先に出てくるほうを左に置く。
  const founders = [...visible]
    .filter((id) => !structuralParentUnion.has(id))
    .sort((a, b) => {
      if (a === start) return -1;
      if (b === start) return 1;
      const ga = generation.get(a) ?? 0;
      const gb = generation.get(b) ?? 0;
      if (ga !== gb) return ga - gb;
      const sa = graph.personById.get(a)!.birthSort ?? Number.POSITIVE_INFINITY;
      const sb = graph.personById.get(b)!.birthSort ?? Number.POSITIVE_INFINITY;
      if (sa !== sb) return sa - sb;
      return a < b ? -1 : 1;
    });
  const clans: Clan[] = [];
  const drawnAsSpouse = new Set<string>();
  const found = (anchor: string) => {
    const clan = { protos: [], joints: [] } as unknown as Clan;
    clan.root = createProto(anchor, clan);
    clans.push(clan);
  };
  for (const id of founders) {
    if (drawnAsSpouse.has(id)) continue;
    if (!hasBlock(id)) {
      const [only] = unionsOf.get(id) ?? [];
      const partner = only && partnerOf(only, id);
      if (partner && hasBlock(partner)) continue;
      if (partner) drawnAsSpouse.add(partner);
    }
    found(id);
  }
  // 親子の登録が輪になっているなど、どの始祖からもたどれない人も、必ずどこかに出す。
  for (const id of visible) if (hasBlock(id) && !protoByAnchor.has(id)) found(id);

  // 両方に親がいる夫婦を、上の世代から順に、分身なしでつなぐ。
  const clanOf = (id: string | null) => {
    const own = id && protoByAnchor.get(id);
    if (own) return own.clan;
    const [union] = (id && unionsOf.get(id)) || [];
    const partner = id && union && partnerOf(union, id);
    return partner ? protoByAnchor.get(partner)?.clan : undefined;
  };
  const startClan = clanOf(start);
  const couples: Couple[] = [...protoByAnchor.values()]
    .flatMap((owner) =>
      owner.unions.flatMap(({ union, partner: id, duplicate }) => {
        const partner = id && protoByAnchor.get(id);
        if (duplicate || !partner) return [];
        // 夫を左に。終わった婚姻の相手は左に置く。
        const partnerLeft = union.endReason
          ? true
          : isMale(partner.anchor) && !isMale(owner.anchor);
        return [{ union, owner, partner, prefer: (partnerLeft ? 'L' : 'R') as Side }];
      }),
    )
    .sort((a, b) => {
      const ga = generation.get(a.owner.anchor) ?? 0;
      const gb = generation.get(b.owner.anchor) ?? 0;
      if (ga !== gb) return ga - gb;
      const ca = a.union.children.length > 0 ? 0 : 1;
      const cb = b.union.children.length > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return a.union.id < b.union.id ? -1 : 1;
    });
  const relatives = alignRows(clans, couples, startClan);
  const joints = joinClans(couples, unplaceable);
  const couplesOf = new Map<Clan, Couple[]>();
  for (const couple of couples) {
    for (const clan of new Set([couple.owner.clan, couple.partner.clan])) {
      const list = couplesOf.get(clan);
      if (list) list.push(couple);
      else couplesOf.set(clan, [couple]);
    }
  }
  for (const clan of clans) applySiblingOrder(clan);

  // 起点のいるまとまりをいちばん左に、あとは始祖の順に並べる。分身でつながる一族は、続けて並べる。
  // つながりのない家族とは、いちばん上の世代どうしをそろえ、先祖を足しても、
  // こちらの上に空の行ができないようにする。
  const groups: Clan[][] = [];
  const grouped = new Set<Clan>();
  let top: number | null = null;
  for (const clan of [...(startClan ? [startClan] : []), ...clans]) {
    if (grouped.has(clan)) continue;
    const family = relatives.get(clan)!;
    const highest = family.reduce((min, item) => Math.min(min, item.root.row), Infinity);
    top ??= highest;
    const shift = top - highest;
    // 分身を何人もはさむときは、近いつながりから順に並べる。
    const near = [clan];
    for (const from of near) {
      if (grouped.has(from)) continue;
      const group = connected(entrance(from) ?? from);
      groups.push(group);
      for (const item of group) {
        grouped.add(item);
        if (shift !== 0) {
          for (const proto of item.protos) {
            proto.row += shift;
            proto.maxRow += shift;
          }
        }
        for (const { owner, partner } of couplesOf.get(item) ?? [])
          near.push(owner.clan, partner.clan);
      }
    }
  }

  // ここから、描く順にブロックを確定する。自分のブロックを持つ人は、よその欄では分身になる。
  const ghostCount = new Map<string, number>();
  const slotFor = (personId: string, own: boolean): BlockSlot => {
    if (own || !protoByAnchor.has(personId)) {
      primaryNodeByPerson.set(personId, personId);
      return { nodeId: personId, personId, isGhost: false };
    }
    const n = (ghostCount.get(personId) ?? 1) + 1;
    ghostCount.set(personId, n);
    return { nodeId: `${personId}#${n}`, personId, isGhost: true, primaryNodeId: personId };
  };

  const blockJoints = new Map<string, BlockJoint>(
    joints.map(({ union, side, near = false }) => [
      union.id,
      {
        unionId: union.id,
        ownerBlockId: '',
        partnerBlockId: '',
        side,
        gap: 0,
        near,
        pad: 0,
        pushes: 0,
        tried: new Map(),
      },
    ]),
  );
  const idOf = new Map<Proto, string>();
  const createBlock = (proto: Proto, parent?: Block['parent']): void => {
    const id = `b${idOf.size}`;
    idOf.set(proto, id);
    const { left, right, singles, joined } = arrange(proto);
    const slots: BlockSlot[] = [];
    const slotOf = new Map<ProtoUnion, number>();
    // 相手の側で描く夫婦は、子のぶら下がるこちらにだけ、線と場所を残す。
    const reserve = (item: ProtoUnion | undefined) => {
      const joint = item && blockJoints.get(item.union.id);
      if (!joint) return;
      if (item.duplicate) {
        joint.partnerBlockId = id;
        return;
      }
      joint.ownerBlockId = id;
      slotOf.set(item, slots.length);
      slots.push({ nodeId: item.partner!, personId: item.partner!, isGhost: false, joint });
    };
    const seat = (item: ProtoUnion) => {
      slotOf.set(item, slots.length);
      slots.push(slotFor(item.partner!, false));
    };
    reserve(joined.L);
    left.forEach(seat);
    const anchorSlot = slots.length;
    slots.push(slotFor(proto.anchor, true));
    for (const item of singles) slotOf.set(item, anchorSlot);
    right.forEach(seat);
    reserve(joined.R);

    const block: Block = {
      id,
      anchorPersonId: proto.anchor,
      anchorSlot,
      generation: proto.row,
      slots,
      unions: [],
      parent,
    };
    blocks.set(id, block);
    for (const item of proto.unions) {
      const slot = slotOf.get(item);
      if (slot === undefined) continue;
      const { union } = item;
      block.unions.push({
        unionId: union.id,
        type: union.type,
        endReason: union.endReason ?? null,
        leftSlot: Math.min(anchorSlot, slot),
        rightSlot: Math.max(anchorSlot, slot),
        single: !item.partner,
        duplicate: item.duplicate,
        childBlockIds: [],
        childRelations: Object.fromEntries(
          item.children.map((child) => [
            child.anchor,
            union.children.find((c) => c.personId === child.anchor)?.relation ?? 'biological',
          ]),
        ),
      });
      const drawn = block.unions[block.unions.length - 1]!;
      for (const child of item.children) {
        createBlock(child, { blockId: id, unionId: union.id });
        drawn.childBlockIds.push(idOf.get(child)!);
      }
    }
  };
  for (const clan of clans) createBlock(clan.root);
  for (const { union, host } of joints)
    if (host) blockJoints.get(union.id)!.hostBlockId = idOf.get(host);
  const jointsByHost = new Map<string, BlockJoint[]>();
  for (const joint of blockJoints.values()) {
    if (!joint.hostBlockId) continue;
    const list = jointsByHost.get(joint.hostBlockId);
    if (list) list.push(joint);
    else jointsByHost.set(joint.hostBlockId, [joint]);
  }

  return {
    blocks,
    components: groups.map((group) => group.map((clan) => idOf.get(clan.root)!)),
    joints: [...blockJoints.values()],
    jointsByHost,
    apart: couples
      .filter(({ union }) => !blockJoints.has(union.id))
      .map(({ owner, partner }) => ({
        ownerBlockId: idOf.get(owner)!,
        partnerBlockId: idOf.get(partner)!,
      })),
    primaryNodeByPerson,
    hiddenParents,
    hiddenChildren,
    collapsible,
    extraLinks,
  };
}
