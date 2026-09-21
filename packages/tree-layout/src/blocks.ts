import type {
  ChildRelation,
  TreePayload,
  TreePerson,
  TreeUnion,
  UnionEndReason,
  UnionType,
} from '@family-tree/shared';
import type { LayoutInput } from './options.js';

export interface BlockSlot {
  nodeId: string;
  personId: string;
  isGhost: boolean;
  primaryNodeId?: string;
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

export interface BlockForest {
  blocks: Map<string, Block>;
  rootBlockIds: string[];
  /** 人物ID → 本体ノードID。 */
  primaryNodeByPerson: Map<string, string>;
  /** 隠れている親を持つ人物。 */
  hiddenParents: Set<string>;
  /** 子孫を畳んでいる人物。 */
  hiddenChildren: Set<string>;
  /** 構造木に載せられなかった親子関係（養子縁組など）。 */
  extraLinks: { unionId: string; childPersonId: string; relation: ChildRelation }[];
}

interface Graph {
  personById: Map<string, TreePerson>;
  unionById: Map<string, TreeUnion>;
  /** 人物 → 配偶者として属するUnion。 */
  partnerUnions: Map<string, TreeUnion[]>;
  /** 人物 → 子として属するUnion。 */
  childUnions: Map<string, TreeUnion[]>;
}

function buildGraph(payload: TreePayload): Graph {
  const personById = new Map(payload.persons.map((p) => [p.id, p]));
  const unionById = new Map<string, TreeUnion>();
  const partnerUnions = new Map<string, TreeUnion[]>();
  const childUnions = new Map<string, TreeUnion[]>();
  const push = (
    map: Map<string, TreeUnion[]>,
    key: string | null | undefined,
    union: TreeUnion,
  ) => {
    if (!key || !personById.has(key)) return;
    const list = map.get(key);
    if (list) list.push(union);
    else map.set(key, [union]);
  };
  // 並びが入力順に左右されないよう、UnionはIDで整列してから索引を作る。
  const unions = [...payload.unions].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const union of unions) {
    unionById.set(union.id, union);
    push(partnerUnions, union.partnerAId, union);
    push(partnerUnions, union.partnerBId, union);
    for (const child of union.children) push(childUnions, child.personId, union);
  }
  return { personById, unionById, partnerUnions, childUnions };
}

function partnerOf(union: TreeUnion, personId: string): string | null {
  if (union.partnerAId === personId) return union.partnerBId ?? null;
  if (union.partnerBId === personId) return union.partnerAId ?? null;
  return null;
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

export interface VisibleSet {
  visible: Set<string>;
  generation: Map<string, number>;
  /** 折りたたみによって隠された人物（別の木として出さない）。 */
  suppressed: Set<string>;
}

/** 表示する人物と世代を決める（要件 8章「表示範囲」「世代」）。 */
export function computeVisible(graph: Graph, seeds: string[], input: LayoutInput): VisibleSet {
  const expanded = new Set(input.expandedParents ?? []);
  const collapsed = new Set(input.collapsedDescendants ?? []);
  const visible = new Set<string>();
  const generation = new Map<string, number>();
  const suppressedSeeds: string[] = [];

  const queue: [string, number][] = seeds.map((id) => [id, 0]);
  for (let head = 0; head < queue.length; head++) {
    const [personId, gen] = queue[head]!;
    if (visible.has(personId)) continue;
    if (!graph.personById.has(personId)) continue;
    visible.add(personId);
    generation.set(personId, gen);

    for (const union of graph.partnerUnions.get(personId) ?? []) {
      const partner = partnerOf(union, personId);
      if (partner) queue.push([partner, gen]);
      if (!collapsed.has(personId)) {
        for (const child of union.children) queue.push([child.personId, gen + 1]);
      }
    }
    for (const union of graph.childUnions.get(personId) ?? []) {
      for (const parentId of [union.partnerAId, union.partnerBId]) {
        if (!parentId) continue;
        if (expanded.has(personId)) queue.push([parentId, gen - 1]);
        else suppressedSeeds.push(parentId);
      }
    }
  }

  // 折りたたんだ親側は、別の連結成分として復活させない。
  const suppressed = new Set<string>();
  const sq = suppressedSeeds.filter((id) => !visible.has(id));
  for (let head = 0; head < sq.length; head++) {
    const personId = sq[head]!;
    if (visible.has(personId) || suppressed.has(personId)) continue;
    suppressed.add(personId);
    for (const union of graph.partnerUnions.get(personId) ?? []) {
      const partner = partnerOf(union, personId);
      if (partner) sq.push(partner);
      for (const child of union.children) sq.push(child.personId);
    }
    for (const union of graph.childUnions.get(personId) ?? []) {
      for (const parentId of [union.partnerAId, union.partnerBId]) if (parentId) sq.push(parentId);
    }
  }

  return { visible, generation, suppressed };
}

/** 起点の人物を決める。 */
function pickStart(payload: TreePayload, input: LayoutInput, graph: Graph): string | null {
  const candidates = [input.startPersonId, payload.rootPersonId, payload.selfPersonId];
  for (const id of candidates) if (id && graph.personById.has(id)) return id;
  // 親のいない人物のうち、最も古く生まれた人を始祖とみなす。
  let best: TreePerson | null = null;
  for (const person of payload.persons) {
    if ((graph.childUnions.get(person.id) ?? []).length > 0) continue;
    if (!best) best = person;
    else {
      const a = person.birthSort ?? Number.POSITIVE_INFINITY;
      const b = best.birthSort ?? Number.POSITIVE_INFINITY;
      if (a < b || (a === b && person.id < best.id)) best = person;
    }
  }
  return best?.id ?? payload.persons[0]?.id ?? null;
}

/** 家族ブロックの森を作る（要件 8章「家族ブロック」）。 */
export function buildBlockForest(payload: TreePayload, input: LayoutInput): BlockForest {
  const graph = buildGraph(payload);
  const collapsed = new Set(input.collapsedDescendants ?? []);
  const start = pickStart(payload, input, graph);

  const blocks = new Map<string, Block>();
  const rootBlockIds: string[] = [];
  const primaryNodeByPerson = new Map<string, string>();
  const hiddenParents = new Set<string>();
  const hiddenChildren = new Set<string>();
  const extraLinks: BlockForest['extraLinks'] = [];
  if (!start) {
    return { blocks, rootBlockIds, primaryNodeByPerson, hiddenParents, hiddenChildren, extraLinks };
  }

  const { visible, generation, suppressed } = computeVisible(graph, [start], input);

  // 表示対象だがどこからもたどれなかった人物は、別の木として右側に並べる。
  const extraSeeds: string[] = [];
  for (const person of payload.persons) {
    if (visible.has(person.id) || suppressed.has(person.id)) continue;
    const more = computeVisible(graph, [person.id], input);
    for (const [id, gen] of more.generation) {
      if (!visible.has(id)) {
        visible.add(id);
        generation.set(id, gen);
      }
    }
    extraSeeds.push(person.id);
  }

  const visibleUnions = (list: TreeUnion[] | undefined): TreeUnion[] =>
    (list ?? []).filter(
      (u) =>
        (!u.partnerAId || visible.has(u.partnerAId)) &&
        (!u.partnerBId || visible.has(u.partnerBId)) &&
        (visible.has(u.partnerAId ?? '') || visible.has(u.partnerBId ?? '')),
    );

  /** その人物が「子」として構造木にぶら下がるUnion。 */
  const structuralParentUnion = new Map<string, TreeUnion>();
  for (const personId of visible) {
    const unions = visibleUnions(graph.childUnions.get(personId)).sort((a, b) => {
      const ar = a.children.find((c) => c.personId === personId)?.relation ?? 'biological';
      const br = b.children.find((c) => c.personId === personId)?.relation ?? 'biological';
      const rank = (r: ChildRelation) => (r === 'biological' ? 0 : 1);
      if (rank(ar) !== rank(br)) return rank(ar) - rank(br);
      return a.id < b.id ? -1 : 1;
    });
    const chosen = unions[0];
    if (chosen) {
      structuralParentUnion.set(personId, chosen);
      for (const other of unions.slice(1)) {
        const rel = other.children.find((c) => c.personId === personId)?.relation ?? 'biological';
        extraLinks.push({ unionId: other.id, childPersonId: personId, relation: rel });
      }
    }
    // 親がデータ上は居るのに、この描画では隠れている人には「＋両親を表示」を出す。
    if (!chosen && (graph.childUnions.get(personId) ?? []).length > 0) hiddenParents.add(personId);
    if (
      collapsed.has(personId) &&
      (graph.partnerUnions.get(personId) ?? []).some((u) => u.children.length > 0)
    ) {
      hiddenChildren.add(personId);
    }
  }

  // ルートを選ぶ：親が見えていない人物のうち、配偶者に「子として繋がる人」がいない人。
  const orderedCandidates = [...visible]
    .filter((id) => !structuralParentUnion.has(id))
    .sort((a, b) => {
      if (a === start) return -1;
      if (b === start) return 1;
      const ga = generation.get(a) ?? 0;
      const gb = generation.get(b) ?? 0;
      if (ga !== gb) return ga - gb;
      const pa = graph.personById.get(a)!;
      const pb = graph.personById.get(b)!;
      const sa = pa.birthSort ?? Number.POSITIVE_INFINITY;
      const sb = pb.birthSort ?? Number.POSITIVE_INFINITY;
      if (sa !== sb) return sa - sb;
      return a < b ? -1 : 1;
    });

  const takenAsSpouse = new Set<string>();
  const rootAnchors: string[] = [];
  for (const personId of orderedCandidates) {
    if (takenAsSpouse.has(personId)) continue;
    const partners = visibleUnions(graph.partnerUnions.get(personId))
      .map((u) => partnerOf(u, personId))
      .filter((p): p is string => !!p);
    if (partners.some((p) => structuralParentUnion.has(p))) {
      takenAsSpouse.add(personId);
      continue;
    }
    rootAnchors.push(personId);
    for (const p of partners) if (!structuralParentUnion.has(p)) takenAsSpouse.add(p);
  }
  // 見つからなかった連結成分の起点も確実にルートにする。
  for (const seed of extraSeeds) {
    if (
      !takenAsSpouse.has(seed) &&
      !structuralParentUnion.has(seed) &&
      !rootAnchors.includes(seed)
    ) {
      rootAnchors.push(seed);
    }
  }

  const anchors = new Set<string>([...rootAnchors, ...structuralParentUnion.keys()]);
  // 本体ノードはアンカーが必ず取る。残りは最初に使ったブロックが取る。
  const ghostCount = new Map<string, number>();
  const usedPrimary = new Set<string>();
  const nodeIdFor = (personId: string, asAnchor: boolean): BlockSlot => {
    if (asAnchor || !usedPrimary.has(personId)) {
      usedPrimary.add(personId);
      primaryNodeByPerson.set(personId, personId);
      return { nodeId: personId, personId, isGhost: false };
    }
    const n = (ghostCount.get(personId) ?? 1) + 1;
    ghostCount.set(personId, n);
    return { nodeId: `${personId}#${n}`, personId, isGhost: true, primaryNodeId: personId };
  };
  // アンカーは自分のブロックで本体になるので、配偶者スロットに出てきたら分身にする。
  for (const anchor of anchors) usedPrimary.add(anchor);

  const renderedUnions = new Set<string>();
  let blockSeq = 0;

  const createBlock = (anchorPersonId: string, gen: number, parent?: Block['parent']): Block => {
    const id = `b${blockSeq++}`;
    const unions = visibleUnions(graph.partnerUnions.get(anchorPersonId)).sort(
      compareUnionsForSlots,
    );
    const ended = unions.filter((u) => !!u.endReason);
    const ongoing = unions.filter((u) => !u.endReason);

    const slots: BlockSlot[] = [];
    const addSlot = (personId: string, asAnchor = false): number => {
      slots.push(nodeIdFor(personId, asAnchor));
      return slots.length - 1;
    };

    const unionSlot = new Map<string, number>();
    for (const union of ended) {
      const partner = partnerOf(union, anchorPersonId);
      unionSlot.set(union.id, partner ? addSlot(partner) : -1);
    }
    const anchorSlot = addSlot(anchorPersonId, true);
    for (const union of ongoing) {
      const partner = partnerOf(union, anchorPersonId);
      unionSlot.set(union.id, partner ? addSlot(partner) : -1);
    }

    const blockUnions: BlockUnion[] = [];
    for (const union of [...ended, ...ongoing]) {
      const partnerIndex = unionSlot.get(union.id) ?? -1;
      const single = partnerIndex < 0;
      const leftSlot = single ? anchorSlot : Math.min(anchorSlot, partnerIndex);
      const rightSlot = single ? anchorSlot : Math.max(anchorSlot, partnerIndex);
      const duplicate = renderedUnions.has(union.id);
      renderedUnions.add(union.id);
      blockUnions.push({
        unionId: union.id,
        type: union.type,
        endReason: union.endReason ?? null,
        leftSlot,
        rightSlot,
        single,
        duplicate,
        childBlockIds: [],
        childRelations: {},
      });
    }

    const block: Block = {
      id,
      anchorPersonId,
      anchorSlot,
      generation: gen,
      slots,
      unions: blockUnions,
      parent,
    };
    blocks.set(id, block);

    if (!collapsed.has(anchorPersonId)) {
      for (const blockUnion of blockUnions) {
        if (blockUnion.duplicate) continue;
        const union = graph.unionById.get(blockUnion.unionId)!;
        const children = union.children
          .filter(
            (c) =>
              visible.has(c.personId) && structuralParentUnion.get(c.personId)?.id === union.id,
          )
          .map((c) => ({
            person: graph.personById.get(c.personId)!,
            position: c.position,
            relation: c.relation,
          }))
          .sort(compareChildren);
        for (const child of children) {
          const childBlock = createBlock(child.person.id, gen + 1, {
            blockId: id,
            unionId: union.id,
          });
          blockUnion.childBlockIds.push(childBlock.id);
          blockUnion.childRelations[child.person.id] = child.relation;
        }
      }
    } else if (
      blockUnions.some((u) => (graph.unionById.get(u.unionId)?.children.length ?? 0) > 0)
    ) {
      hiddenChildren.add(anchorPersonId);
    }

    return block;
  };

  const created = new Set<string>();
  for (const anchor of rootAnchors) {
    if (created.has(anchor)) continue;
    created.add(anchor);
    const root = createBlock(anchor, generation.get(anchor) ?? 0);
    rootBlockIds.push(root.id);
  }

  return { blocks, rootBlockIds, primaryNodeByPerson, hiddenParents, hiddenChildren, extraLinks };
}
