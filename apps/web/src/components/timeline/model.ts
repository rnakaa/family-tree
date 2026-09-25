import type { Locale, TreePerson } from '@family-tree/shared/pure';
import { waerekiEras } from '@family-tree/shared/pure';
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

export interface Era {
  key: string;
  label: string;
  start: number;
  end: number;
}

/**
 * 時代の帯。日本の家系図なので元号で区切る（明治・大正・昭和・平成・令和）。
 * 日本語以外ではローマ字・キリル文字で出す。
 */
export function erasBetween(from: number, to: number, locale: Locale): Era[] {
  const ordered = [...waerekiEras].reverse();
  const ruNames: Record<string, string> = {
    Meiji: 'Мэйдзи',
    Taisho: 'Тайсё',
    Showa: 'Сёва',
    Heisei: 'Хэйсэй',
    Reiwa: 'Рэйва',
  };
  const out: Era[] = [];
  for (const [index, era] of ordered.entries()) {
    const start = era.start.y;
    const end = ordered[index + 1]?.start.y ?? new Date().getFullYear() + 1;
    if (end < from || start > to) continue;
    const label =
      locale === 'ja'
        ? era.name
        : locale === 'ru'
          ? (ruNames[era.romaji] ?? era.romaji)
          : era.romaji;
    out.push({ key: era.romaji, label, start, end });
  }
  // 明治より前は「江戸」とだけ置いておく。
  if (from < 1868) {
    out.unshift({
      key: 'Edo',
      label: locale === 'ja' ? '江戸' : locale === 'ru' ? 'Эдо' : 'Edo',
      start: Math.min(from, 1603),
      end: 1868,
    });
  }
  return out;
}

/** 年ごとにまとめる。同じ年の中は並び順のまま。 */
export function groupByYear(events: TimelineEvent[]): [number, TimelineEvent[]][] {
  const groups = new Map<number, TimelineEvent[]>();
  for (const event of events) {
    const list = groups.get(event.date.year);
    if (list) list.push(event);
    else groups.set(event.date.year, [event]);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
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

/** 範囲の端を10年単位に丸める（目盛りをきれいにそろえるため）。 */
export function decadeRange(events: TimelineEvent[], persons: TreePerson[]): [number, number] {
  const years = [
    ...events.map((event) => event.date.year),
    ...persons
      .flatMap((person) => [person.birthYear, person.deathYear])
      .filter((year): year is number => typeof year === 'number'),
  ];
  const now = new Date().getFullYear();
  if (years.length === 0) return [now - 100, now];
  const min = Math.min(...years);
  const max = Math.max(now, ...years);
  return [Math.floor(min / 10) * 10, Math.ceil((max + 1) / 10) * 10];
}
