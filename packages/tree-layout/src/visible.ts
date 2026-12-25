import type { TreePayload, TreePerson, TreeUnion } from '@family-tree/shared';
import type { LayoutInput } from './options.js';

export interface Graph {
  personById: Map<string, TreePerson>;
  unions: TreeUnion[];
  /** 人物 → 配偶者として属するUnion。 */
  partnerUnions: Map<string, TreeUnion[]>;
  /** 人物 → 子として属するUnion。 */
  childUnions: Map<string, TreeUnion[]>;
}

export function buildGraph(payload: TreePayload): Graph {
  const personById = new Map(payload.persons.map((p) => [p.id, p]));
  const partnerUnions = new Map<string, TreeUnion[]>();
  const childUnions = new Map<string, TreeUnion[]>();
  const push = (map: Map<string, TreeUnion[]>, key: string, union: TreeUnion) => {
    const list = map.get(key);
    if (list) list.push(union);
    else map.set(key, [union]);
  };
  const known = (id: string | null | undefined) => (id && personById.has(id) ? id : null);
  const unions: TreeUnion[] = [];
  // 並びが入力順に左右されないよう、UnionはIDで整列してから索引を作る。
  for (const raw of [...payload.unions].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    // 消された人は「相手が空」と同じに扱う。残った親と子のつながりまで切らない。
    const a = known(raw.partnerAId);
    const b = known(raw.partnerBId);
    if (!a && !b) continue;
    const union: TreeUnion = {
      ...raw,
      partnerAId: a,
      partnerBId: b === a ? null : b,
      children: raw.children.filter((c) => personById.has(c.personId)),
    };
    unions.push(union);
    for (const id of partnersOf(union)) push(partnerUnions, id, union);
    for (const child of union.children) push(childUnions, child.personId, union);
  }
  return { personById, unions, partnerUnions, childUnions };
}

export function partnersOf(union: TreeUnion): string[] {
  return [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
}

export function partnerOf(union: TreeUnion, personId: string): string | null {
  return partnersOf(union).find((id) => id !== personId) ?? null;
}

export interface Visibility {
  visible: Set<string>;
  generation: Map<string, number>;
  /** 起点の人物。 */
  start: string | null;
  /** 親側を畳んでいる人物（「＋両親を表示」を出す）。 */
  hiddenParents: Set<string>;
  /** 子孫を畳んでいる人物。 */
  hiddenChildren: Set<string>;
  /** 親側を畳める人物。別の道でもつながる親は、ここで切っても消えないので畳めない。 */
  collapsible: Set<string>;
}

/**
 * 表示する人物と世代を決める（要件 8章「表示範囲」「世代」）。
 * 初めから全員を出し、見る人が畳んだところだけを隠す。起点や「自分」の設定では、誰も消えない。
 */
export function computeVisible(payload: TreePayload, graph: Graph, input: LayoutInput): Visibility {
  const visible = visiblePersons(graph, input, [input.startPersonId, payload.rootPersonId]);
  const start = pickStart(payload, input, graph, visible);

  const generation = new Map<string, number>();
  const spread = (seed: string) => {
    const queue: [string, number][] = [[seed, 0]];
    for (let head = 0; head < queue.length; head++) {
      const [id, gen] = queue[head]!;
      if (generation.has(id) || !visible.has(id)) continue;
      generation.set(id, gen);
      for (const union of graph.partnerUnions.get(id) ?? []) {
        for (const partner of partnersOf(union)) queue.push([partner, gen]);
        for (const child of union.children) queue.push([child.personId, gen + 1]);
      }
      for (const union of graph.childUnions.get(id) ?? []) {
        for (const parent of partnersOf(union)) queue.push([parent, gen - 1]);
      }
    }
  };
  if (start) spread(start);
  for (const person of payload.persons) spread(person.id);

  const hiddenParents = new Set<string>();
  const hiddenChildren = new Set<string>();
  for (const id of input.collapsedParents ?? []) {
    if (!visible.has(id)) continue;
    const parents = (graph.childUnions.get(id) ?? []).flatMap(partnersOf);
    if (parents.some((parent) => !visible.has(parent))) hiddenParents.add(id);
  }
  for (const id of input.collapsedDescendants ?? []) {
    if (!visible.has(id)) continue;
    const children = (graph.partnerUnions.get(id) ?? []).flatMap((u) => u.children);
    if (children.some((child) => !visible.has(child.personId))) hiddenChildren.add(id);
  }

  const collapsible = collapsibleParents(graph);
  for (const id of collapsible)
    if (!visible.has(id) || hiddenParents.has(id)) collapsible.delete(id);
  return { visible, generation, start, hiddenParents, hiddenChildren, collapsible };
}

/** 畳んだところで図を切り、切り離された側だけを隠す。 */
function visiblePersons(
  graph: Graph,
  input: LayoutInput,
  keep: (string | null | undefined)[],
): Set<string> {
  const all = new Set(graph.personById.keys());
  /** 切る親子の線 → どちらの側を隠すか。 */
  const cuts = new Map<string, 'parents' | 'child'>();
  const key = (union: TreeUnion, childId: string) => `${union.id}|${childId}`;
  for (const id of input.collapsedParents ?? []) {
    for (const union of graph.childUnions.get(id) ?? []) cuts.set(key(union, id), 'parents');
  }
  for (const id of input.collapsedDescendants ?? []) {
    for (const union of graph.partnerUnions.get(id) ?? []) {
      for (const child of union.children) {
        if (!cuts.has(key(union, child.personId))) cuts.set(key(union, child.personId), 'child');
      }
    }
  }
  if (cuts.size === 0) return all;

  const label = (respectCuts: boolean): Map<string, number> => {
    const group = new Map<string, number>();
    let next = 0;
    for (const seed of all) {
      if (group.has(seed)) continue;
      const id = next++;
      group.set(seed, id);
      const queue = [seed];
      const visit = (person: string) => {
        if (group.has(person)) return;
        group.set(person, id);
        queue.push(person);
      };
      const open = (union: TreeUnion, childId: string) =>
        !respectCuts || !cuts.has(key(union, childId));
      for (let head = 0; head < queue.length; head++) {
        const person = queue[head]!;
        for (const union of graph.partnerUnions.get(person) ?? []) {
          partnersOf(union).forEach(visit);
          for (const c of union.children) if (open(union, c.personId)) visit(c.personId);
        }
        for (const union of graph.childUnions.get(person) ?? []) {
          if (open(union, person)) partnersOf(union).forEach(visit);
        }
      }
    }
    return group;
  };

  const part = label(true);
  const hidden = new Set<number>();
  for (const union of graph.unions) {
    const parents = part.get(partnersOf(union)[0]!)!;
    for (const child of union.children) {
      const side = cuts.get(key(union, child.personId));
      const own = part.get(child.personId)!;
      if (side && own !== parents) hidden.add(side === 'parents' ? parents : own);
    }
  }
  // 互いに隠し合って誰も残らないときは、起点のいる側（なければ先頭の人の側）を残す。
  const whole = label(false);
  const alive = new Set<number>();
  for (const id of all) if (!hidden.has(part.get(id)!)) alive.add(whole.get(id)!);
  for (const id of [...keep, ...all]) {
    if (!id || !all.has(id) || alive.has(whole.get(id)!)) continue;
    alive.add(whole.get(id)!);
    hidden.delete(part.get(id)!);
  }
  return new Set([...all].filter((id) => !hidden.has(part.get(id)!)));
}

/** 起点の人物を決める。「自分」では変えない（どの家族が開いても同じ図にするため）。 */
function pickStart(
  payload: TreePayload,
  input: LayoutInput,
  graph: Graph,
  visible: Set<string>,
): string | null {
  for (const id of [input.startPersonId, payload.rootPersonId])
    if (id && visible.has(id)) return id;
  // 親のいない人物のうち、最も古く生まれた人を始祖とみなす。
  let best: TreePerson | null = null;
  let first: string | null = null;
  for (const person of payload.persons) {
    if (!visible.has(person.id)) continue;
    first ??= person.id;
    if ((graph.childUnions.get(person.id) ?? []).length > 0) continue;
    if (!best) best = person;
    else {
      const a = person.birthSort ?? Number.POSITIVE_INFINITY;
      const b = best.birthSort ?? Number.POSITIVE_INFINITY;
      if (a < b || (a === b && person.id < best.id)) best = person;
    }
  }
  return best?.id ?? first;
}

/**
 * 親側を畳める人物を集める。親への線と、本人のほかの線が同じ輪の中にあると（いとこ婚など）、
 * そこで切っても親は別の道でつながったままなので、畳むボタンを出さない。
 */
function collapsibleParents(graph: Graph): Set<string> {
  // 人物とUnionを点、つながりを辺とみなして、輪（二重連結成分）ごとに辺へ番号を付ける。
  const index = new Map<string, number>();
  for (const id of graph.personById.keys()) index.set(id, index.size);
  const offset = index.size;
  const edges: { person: number; union: number; toParents: boolean }[] = [];
  const adjacent: number[][] = Array.from({ length: offset + graph.unions.length }, () => []);
  graph.unions.forEach((union, i) => {
    const add = (personId: string, toParents: boolean) => {
      const person = index.get(personId)!;
      adjacent[person]!.push(edges.length);
      adjacent[offset + i]!.push(edges.length);
      edges.push({ person, union: offset + i, toParents });
    };
    for (const id of partnersOf(union)) add(id, false);
    for (const child of union.children) add(child.personId, true);
  });

  const ring = new Array<number>(edges.length).fill(-1);
  const order = new Array<number>(adjacent.length).fill(-1);
  const low = new Array<number>(adjacent.length).fill(0);
  let clock = 0;
  let rings = 0;
  const trail: number[] = [];
  for (let root = 0; root < offset; root++) {
    if (order[root] !== -1) continue;
    order[root] = low[root] = clock++;
    const stack = [{ node: root, via: -1, next: 0 }];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const edge = adjacent[top.node]![top.next++];
      if (edge === undefined) {
        stack.pop();
        const parent = stack[stack.length - 1];
        if (!parent) continue;
        low[parent.node] = Math.min(low[parent.node]!, low[top.node]!);
        if (low[top.node]! >= order[parent.node]!) {
          let popped: number;
          do {
            popped = trail.pop()!;
            ring[popped] = rings;
          } while (popped !== top.via);
          rings++;
        }
        continue;
      }
      if (edge === top.via) continue;
      const { person, union } = edges[edge]!;
      const other = person === top.node ? union : person;
      if (order[other] === -1) {
        trail.push(edge);
        order[other] = low[other] = clock++;
        stack.push({ node: other, via: edge, next: 0 });
      } else if (order[other]! < order[top.node]!) {
        trail.push(edge);
        low[top.node] = Math.min(low[top.node]!, order[other]!);
      }
    }
  }

  const result = new Set<string>();
  for (const [id, node] of index) {
    const own = new Set<number>();
    const up: number[] = [];
    for (const edge of adjacent[node]!) {
      if (edges[edge]!.toParents) up.push(ring[edge]!);
      else own.add(ring[edge]!);
    }
    if (up.length > 0 && !up.some((r) => own.has(r))) result.add(id);
  }
  return result;
}

/**
 * この人が図に出るように、じゃまをしている畳みだけを開いた一覧を返す。
 * 足した人や、さがして選んだ人が、畳んだ側にいても必ず見えるようにする。
 */
export function openCollapsedFor(
  payload: TreePayload,
  collapsedParents: readonly string[],
  personId: string,
): string[] {
  const graph = buildGraph(payload);
  const kept: string[] = [];
  if (!graph.personById.has(personId)) return [...collapsedParents];
  for (const id of collapsedParents) {
    const next = [...kept, id];
    if (visiblePersons(graph, { collapsedParents: next }, [payload.rootPersonId]).has(personId))
      kept.push(id);
  }
  return kept;
}
