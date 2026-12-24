import type { TreePerson } from '@family-tree/shared/pure';
import type { TimelineEvent, TimelineKind } from '@/lib/api';
import * as m from '@/paraglide/messages.js';

export type PersonIndex = Map<string, TreePerson>;

export const kindLabel: Record<TimelineKind, () => string> = {
  birth: m.event_birth,
  death: m.event_death,
  marriage: m.event_marriage,
  separation: m.event_separation,
  education: m.event_education,
  occupation: m.event_occupation,
  residence: m.event_residence,
  certification: m.event_certification,
  other: m.event_other,
};

/** 出来事の種類ごとの色（styles.css の --color-kind-*）。 */
export const kindColor: Record<TimelineKind, string> = {
  birth: 'var(--color-kind-birth)',
  death: 'var(--color-kind-death)',
  marriage: 'var(--color-kind-marriage)',
  separation: 'var(--color-kind-separation)',
  education: 'var(--color-kind-education)',
  occupation: 'var(--color-kind-occupation)',
  residence: 'var(--color-kind-residence)',
  certification: 'var(--color-kind-certification)',
  other: 'var(--color-kind-other)',
};

/** 自分の家系の出来事か、それ以外の出来事か。 */
export type LineFilter = 'mine' | 'others';

/** 家系の人が1人でも関わっていれば、その家系の出来事。 */
export function inLine(event: TimelineEvent, line: ReadonlySet<string>): boolean {
  return event.personIds.some((id) => line.has(id));
}

/**
 * 「自分の家系」か「それ以外」に絞る。どちらも選んでいない（または家系が分からない）なら全部。
 * 2つを合わせると、もれなく重なりなく全部になる。
 */
export function filterByLine(
  events: TimelineEvent[],
  line: ReadonlySet<string> | null,
  filter: LineFilter | null,
): TimelineEvent[] {
  if (!line || !filter) return events;
  return events.filter((event) => inLine(event, line) === (filter === 'mine'));
}

export function peopleOf(event: TimelineEvent, personById: PersonIndex): TreePerson[] {
  return event.personIds
    .map((id) => personById.get(id))
    .filter((person): person is TreePerson => !!person);
}

/** 補足（学校名や地名）。住まいの見出しは地名そのものが多いので、同じなら一度だけ。 */
export function detailOf(event: TimelineEvent): string {
  return [...new Set([event.title, event.placeName].filter(Boolean))].join(' · ');
}
