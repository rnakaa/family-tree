import type { TreePayload } from '@family-tree/shared/pure';
import { type DisplayContext, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { type Family, type Outcome, type Plan, partnersOf } from './links';

/** 編集モードの、操作を言葉にするところ。離す前・選ぶとき・終わったあとで、同じ言い方にそろえる。 */
export interface Words {
  name: (personId: string) => string;
  /** 「◯◯さんと△△さん」。1人なら「◯◯さん」。 */
  people: (personIds: readonly string[]) => string;
  /** これからすること（「…の子にします」）。 */
  will: (plan: Plan) => string;
  /** したこと（「…の子にしました」）。 */
  done: (plan: Plan) => string;
  /** 引いているとき、離したら起きること。 */
  preview: (outcome: Outcome) => string;
}

export function wordsFor(payload: TreePayload, context: DisplayContext): Words {
  const names = new Map(
    payload.persons.map((person) => [person.id, nameOf(person, context) || m.unnamed()]),
  );
  const name = (id: string) => names.get(id) ?? m.unnamed();
  const people = ([a, b]: readonly string[]) =>
    b ? m.tree_couple({ a: name(a!), b: name(b) }) : m.tree_edit_one({ a: name(a ?? '') });
  const will = (plan: Plan) => {
    if (plan.kind === 'couple')
      return m.tree_edit_will_spouse({ a: name(plan.aId), b: name(plan.bId) });
    const child = name(plan.childId);
    const [a, b] = plan.to.parentIds;
    return b
      ? m.tree_edit_will_couple({ child, a: name(a!), b: name(b) })
      : m.tree_edit_will_one({ child, a: name(a!) });
  };
  return {
    name,
    people,
    will,
    done: (plan) => {
      if (plan.kind === 'couple')
        return m.tree_edit_done_spouse({ a: name(plan.aId), b: name(plan.bId) });
      const child = name(plan.childId);
      const [a, b] = plan.to.parentIds;
      return b
        ? m.tree_edit_done_couple({ child, a: name(a!), b: name(b) })
        : m.tree_edit_done_one({ child, a: name(a!) });
    },
    preview: (outcome) => {
      if (outcome.kind === 'no') return refusalText(outcome.reason);
      if (outcome.kind === 'plan') return will(outcome.plan);
      const { ask } = outcome;
      if (ask.kind === 'which-parents')
        return m.tree_edit_will_which({ child: name(ask.childId), a: name(ask.personId) });
      if (ask.kind === 'which-kind')
        return m.tree_edit_will_ask({ a: name(ask.aId), b: name(ask.bId) });
      const first = ask.options[0];
      const parents = first?.kind === 'parents' ? people(first.to.parentIds) : '';
      return m.tree_edit_will_add({ child: name(ask.childId), parents });
    },
  };
}

export const refusalText = (reason: 'loop' | 'already') =>
  reason === 'loop' ? m.tree_edit_no_loop() : m.tree_edit_no_already();

/** その組の親たちを言葉に。 */
export function parentsText(family: Family, unionId: string, words: Words): string {
  const union = family.unions.get(unionId);
  return union ? words.people(partnersOf(family, union)) : '';
}
