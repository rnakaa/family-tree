import type { TreePayload, TreePerson } from '@family-tree/shared';
import { type DisplayContext, formatDate, listOf, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';

/**
 * 同じような名前の人を見分ける手がかり。「太郎さんと花子さんの子 ・ 1985年生まれ」。
 * だれの子かが分からなければ、配偶者か子の名前を出す。
 */
export function cluesOf(payload: TreePayload, context: DisplayContext): Map<string, string[]> {
  const persons = new Map(payload.persons.map((person) => [person.id, person]));
  const parents = new Map<string, string[]>();
  const spouses = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  const put = (map: Map<string, string[]>, id: string, names: string[]) =>
    map.set(id, [...new Set([...(map.get(id) ?? []), ...names])]);
  const given = (id: string | null | undefined) => {
    const person = id ? persons.get(id) : undefined;
    const name = person && nameOf(person, context, true);
    return name ? [name] : [];
  };
  for (const union of payload.unions) {
    const partners = [union.partnerAId, union.partnerBId];
    for (const child of union.children) {
      put(parents, child.personId, partners.flatMap(given));
      for (const id of partners) if (id) put(children, id, given(child.personId));
    }
    if (union.endReason) continue;
    const [a, b] = partners;
    if (a && b) {
      put(spouses, a, given(b));
      put(spouses, b, given(a));
    }
  }
  const joined = (names: string[]) =>
    context.locale === 'ja' ? names.join('さんと') : listOf(names, context.locale);
  const family = (person: TreePerson) => {
    const of = (map: Map<string, string[]>) => map.get(person.id) ?? [];
    if (of(parents).length) return m.self_clue_child({ names: joined(of(parents)) });
    if (of(spouses).length) return m.self_clue_spouse({ names: joined(of(spouses)) });
    if (of(children).length) return m.self_clue_parent({ names: joined(of(children)) });
    return '';
  };
  const born = (person: TreePerson) =>
    person.birthYear
      ? m.self_clue_born({
          year: formatDate(
            { year: person.birthYear, qualifier: 'exact', calendar: 'gregorian' },
            context,
          ),
        })
      : '';
  return new Map(
    payload.persons.map((person) => [person.id, [family(person), born(person)].filter(Boolean)]),
  );
}
