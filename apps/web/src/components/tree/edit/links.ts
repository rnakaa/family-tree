import type { TreePayload, TreeUnion } from '@family-tree/shared/pure';

/**
 * 図の上の編集モードで、「どこへつなげるか」「何が起きるか」を決めるところ。
 * 画面の部品も言葉も持たない。引っぱっても、押しても、一覧から選んでも、ここを通る。
 */

/** つかんでいるもの。子の線の端（どの組の子か）か、人。 */
export type Grip =
  | { kind: 'link'; childId: string; unionId: string }
  | { kind: 'person'; personId: string };

/** 落とす先。夫婦の線か、人。 */
export type Target = { kind: 'union'; unionId: string } | { kind: 'person'; personId: string };

/** 子の行き先。`unionId` は、もう図にある組。なければ保存するときに作る。 */
export interface Destination {
  parentIds: string[];
  unionId: string | null;
  version: number | null;
}

/** 保存する中身。1つの操作で、戻すのも1回。 */
export type Plan =
  | { kind: 'parents'; childId: string; from: string | null; to: Destination }
  | { kind: 'couple'; aId: string; bId: string };

/** 決めるのに、もう1つ聞くこと。 */
export type Ask =
  /** どの相手との子か。 */
  | { kind: 'which-parents'; childId: string; personId: string; options: Plan[] }
  /** もう親がいる子。今の親から移すのか、もう1組足すのか。 */
  | { kind: 'has-parents'; childId: string; options: Plan[] }
  /** 人と人。何としてつなぐか。 */
  | { kind: 'which-kind'; aId: string; bId: string; options: KindOption[] };

export interface KindOption {
  /** a から見て、b は何か。 */
  kind: 'child' | 'parent' | 'couple';
  next: Outcome;
}

export type Outcome =
  | { kind: 'plan'; plan: Plan }
  | { kind: 'ask'; ask: Ask }
  /** つなげない。`loop` は自分や自分の子孫、`already` はもうつながっている。 */
  | { kind: 'no'; reason: 'loop' | 'already' };

const no = (reason: 'loop' | 'already'): Outcome => ({ kind: 'no', reason });

/** 引いているあいだ何度も引くので、組を人から引ける形にしておく。 */
export interface Family {
  unions: Map<string, TreeUnion>;
  /** 人物 → 親として入っている組。 */
  asParent: Map<string, TreeUnion[]>;
  /** 人物 → 子として入っている組。 */
  asChild: Map<string, TreeUnion[]>;
  persons: Set<string>;
}

export function familyOf(payload: TreePayload): Family {
  const persons = new Set(payload.persons.map((person) => person.id));
  const asParent = new Map<string, TreeUnion[]>();
  const asChild = new Map<string, TreeUnion[]>();
  const add = (map: Map<string, TreeUnion[]>, id: string, union: TreeUnion) => {
    const list = map.get(id);
    if (list) list.push(union);
    else map.set(id, [union]);
  };
  for (const union of payload.unions) {
    for (const id of [union.partnerAId, union.partnerBId])
      if (id && persons.has(id)) add(asParent, id, union);
    for (const child of union.children)
      if (persons.has(child.personId)) add(asChild, child.personId, union);
  }
  return { persons, asParent, asChild, unions: new Map(payload.unions.map((u) => [u.id, u])) };
}

/** その組の親たち（消した人は数えない）。 */
export const partnersOf = (family: Family, union: TreeUnion): string[] =>
  [union.partnerAId, union.partnerBId].filter((id): id is string => !!id && family.persons.has(id));

/** 自分と、すべての子孫。この人たちの子にすると、家系が輪になる。 */
export function descendantsOf(family: Family, personId: string): Set<string> {
  const seen = new Set([personId]);
  const queue = [personId];
  for (let id = queue.pop(); id; id = queue.pop())
    for (const union of family.asParent.get(id) ?? [])
      for (const { personId: child } of union.children)
        if (!seen.has(child)) {
          seen.add(child);
          queue.push(child);
        }
  return seen;
}

/** その人の親にはなれない人。自分と子孫（家系が輪になる）、それと、その人の相手。 */
function cannotBeParent(family: Family, personId: string): Set<string> {
  const barred = descendantsOf(family, personId);
  for (const union of family.asParent.get(personId) ?? [])
    for (const id of partnersOf(family, union)) barred.add(id);
  return barred;
}

const destination = (family: Family, union: TreeUnion): Destination => ({
  parentIds: partnersOf(family, union),
  unionId: union.id,
  version: union.version ?? 1,
});

/** 1人だけの親として入るところ。もうその人だけの組があれば、それを使う。 */
function alone(personId: string): Destination {
  return { parentIds: [personId], unionId: null, version: null };
}

/** その行き先が、いけない理由。`from` は、これから離れる組。 */
function refusal(
  family: Family,
  childId: string,
  from: string | null,
  to: Destination,
  barred: Set<string>,
): 'loop' | 'already' | null {
  if (to.parentIds.some((id) => barred.has(id))) return 'loop';
  if (to.parentIds.length === 0) return 'already';
  const current = from ? family.unions.get(from) : undefined;
  if (current) {
    const same = partnersOf(family, current);
    if (to.unionId === from) return 'already';
    if (same.length === to.parentIds.length && same.every((id) => to.parentIds.includes(id)))
      return 'already';
  }
  const others = (family.asChild.get(childId) ?? []).filter((union) => union.id !== from);
  // 同じ人が、二重に親になってしまう。
  if (others.some((union) => partnersOf(family, union).some((id) => to.parentIds.includes(id))))
    return 'already';
  return null;
}

/** 選べる行き先をまとめて、1つなら決め、2つ以上なら聞く。 */
function settle(plans: Plan[], ask: (options: Plan[]) => Ask, always = false): Outcome {
  const [first] = plans;
  if (!first) return no('already');
  if (plans.length === 1 && !always) return { kind: 'plan', plan: first };
  return { kind: 'ask', ask: ask(plans) };
}

/** 子を、落とした先の夫婦（か人）の子にする。`from` があれば、そこから移す。 */
function parentsAt(
  family: Family,
  childId: string,
  from: string | null,
  target: Target,
  barred: Set<string>,
): Outcome {
  const plan = (to: Destination): Plan => ({ kind: 'parents', childId, from, to });
  if (target.kind === 'union') {
    const union = family.unions.get(target.unionId);
    if (!union) return no('already');
    const to = destination(family, union);
    const why = refusal(family, childId, from, to, barred);
    return why ? no(why) : { kind: 'plan', plan: plan(to) };
  }
  const { personId } = target;
  if (barred.has(personId)) return no('loop');
  const couples = (family.asParent.get(personId) ?? [])
    .filter((union) => partnersOf(family, union).length === 2)
    .sort((a, b) => Number(!!a.endReason) - Number(!!b.endReason));
  const allowed = couples
    .map((union) => destination(family, union))
    .filter((to) => !refusal(family, childId, from, to, barred));
  const only = alone(personId);
  const single = !refusal(family, childId, from, only, barred);
  // 相手が1人なら、その2人の子。2人以上いる（か、今の親に落とした）ときは、黙って決めない。
  if (couples.length === 1 && allowed.length === 1)
    return { kind: 'plan', plan: plan(allowed[0]!) };
  return settle(
    [...allowed, ...(single ? [only] : [])].map(plan),
    (options) => ({ kind: 'which-parents', childId, personId, options }),
    couples.length > 0,
  );
}

/** 親のいる子を、別の人や夫婦とつなぐ。今の親から移すか、もう1組足すかを聞く。 */
function newParents(family: Family, childId: string, target: Target, barred: Set<string>): Outcome {
  const current = family.asChild.get(childId) ?? [];
  const added = parentsAt(family, childId, null, target, barred);
  if (current.length === 0) return added;
  const options: Plan[] = [];
  const plansOf = (outcome: Outcome): Plan[] => {
    if (outcome.kind === 'plan') return [outcome.plan];
    return outcome.kind === 'ask' && outcome.ask.kind === 'which-parents'
      ? outcome.ask.options
      : [];
  };
  // 片親だけの子に、もう1人の親をつなぐ。いちばんありそうなので先に出す。
  if (target.kind === 'person')
    for (const union of current) {
      const [one, two] = partnersOf(family, union);
      if (!one || two || one === target.personId) continue;
      const couple = (family.asParent.get(one) ?? []).find((candidate) =>
        partnersOf(family, candidate).includes(target.personId),
      );
      const to: Destination = couple
        ? destination(family, couple)
        : { parentIds: [one, target.personId], unionId: null, version: null };
      if (!refusal(family, childId, union.id, to, barred))
        options.push({ kind: 'parents', childId, from: union.id, to });
    }
  for (const union of current)
    options.push(...plansOf(parentsAt(family, childId, union.id, target, barred)));
  options.push(...plansOf(added));
  const seen = new Set<string>();
  const unique = options.filter((option) => {
    const key = planKey(option);
    return seen.has(key) ? false : seen.add(key);
  });
  if (unique.length === 0) return added.kind === 'no' ? added : no('already');
  return settle(unique, (list) => ({ kind: 'has-parents', childId, options: list }), true);
}

/** 同じ中身の操作は、同じ文字になる。 */
export function planKey(plan: Plan): string {
  if (plan.kind === 'couple') return `couple:${[plan.aId, plan.bId].sort().join('+')}`;
  return `${plan.childId}:${plan.from ?? ''}>${plan.to.unionId ?? plan.to.parentIds.join('+')}`;
}

/** つかんでいるものを、そこに落としたら何が起きるか。 */
export function outcomeOf(family: Family, grip: Grip, target: Target): Outcome {
  if (grip.kind === 'link')
    return parentsAt(
      family,
      grip.childId,
      grip.unionId,
      target,
      cannotBeParent(family, grip.childId),
    );
  const { personId: aId } = grip;
  if (target.kind === 'union') return newParents(family, aId, target, cannotBeParent(family, aId));
  const { personId: bId } = target;
  if (aId === bId) return no('loop');
  const options: KindOption[] = [
    {
      kind: 'parent' as const,
      next: newParents(family, aId, target, cannotBeParent(family, aId)),
    },
    {
      kind: 'child' as const,
      next: newParents(family, bId, grip, cannotBeParent(family, bId)),
    },
    { kind: 'couple' as const, next: couple(family, aId, bId) },
  ].filter((option) => option.next.kind !== 'no');
  return options.length === 0
    ? no('already')
    : { kind: 'ask', ask: { kind: 'which-kind', aId, bId, options } };
}

/** 夫婦としてつなぐ。続いている夫婦を二重に作らない。親子や、親・子孫どうしは夫婦にしない。 */
function couple(family: Family, aId: string, bId: string): Outcome {
  const together = (family.asParent.get(aId) ?? []).some(
    (union) => !union.endReason && partnersOf(family, union).includes(bId),
  );
  if (together) return no('already');
  if (descendantsOf(family, aId).has(bId) || descendantsOf(family, bId).has(aId)) return no('loop');
  return { kind: 'plan', plan: { kind: 'couple', aId, bId } };
}

export interface Targets {
  persons: Set<string>;
  /** 夫婦（2人そろった組）だけ。1人の親へは、その人に落とす。 */
  unions: Set<string>;
}

/** つなげる先を全部。ここにない人は、引いているあいだ暗くする。 */
export function targetsFor(family: Family, grip: Grip): Targets {
  const targets: Targets = { persons: new Set(), unions: new Set() };
  // 1人ずつ子孫をたどり直すと、人数の2乗かかる。つかんだ人の子孫と先祖だけ、先に求める。
  const self = grip.kind === 'link' ? grip.childId : grip.personId;
  const below = cannotBeParent(family, self);
  for (const union of family.unions.values()) {
    if (partnersOf(family, union).length < 2) continue;
    const target: Target = { kind: 'union', unionId: union.id };
    const outcome =
      grip.kind === 'link'
        ? parentsAt(family, self, grip.unionId, target, below)
        : newParents(family, self, target, below);
    if (outcome.kind !== 'no') targets.unions.add(union.id);
  }
  for (const personId of family.persons) {
    if (personId === self) continue;
    const outcome =
      grip.kind === 'link'
        ? parentsAt(family, self, grip.unionId, { kind: 'person', personId }, below)
        : outcomeOf(family, grip, { kind: 'person', personId });
    if (outcome.kind !== 'no') targets.persons.add(personId);
  }
  return targets;
}

/** つかんだ線が、まだ図にあるか（ほかの人が先に変えたら、引くのをやめる）。 */
export function stillThere(family: Family, grip: Grip): boolean {
  if (grip.kind === 'person') return family.persons.has(grip.personId);
  return !!family.asChild.get(grip.childId)?.some((union) => union.id === grip.unionId);
}
