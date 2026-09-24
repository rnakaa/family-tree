import type { AmbiguousDate, FactKind, TreePayload } from '@family-tree/shared/pure';
import { dateSortKey } from '@family-tree/shared/pure';
import { ScrollText } from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState } from '@/components/ui/card';
import type { PersonDetail } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { factKindLabel } from './labels';

interface Entry {
  key: string;
  date: AmbiguousDate;
  sort: number;
  label: string;
  title: string;
  detail?: string | null;
  tone: string;
  /** その時の年齢（生年が分かるときだけ）。 */
  age?: number | null;
}

const factTone: Record<FactKind, string> = {
  education: 'var(--color-kind-education)',
  occupation: 'var(--color-kind-occupation)',
  residence: 'var(--color-kind-residence)',
  certification: 'var(--color-kind-certification)',
  milestone: 'var(--color-accent)',
  other: 'var(--color-kind-other)',
};

/**
 * その人の経歴書（要件 7章・12章）。
 * 誕生から旅立ちまで、日付のある記録を1本にまとめて年順に並べる。
 * その時いくつだったかも添えるので、人生の流れが読みやすい。
 */
export function LifeRecord({
  data,
  payload,
  context,
}: {
  data: PersonDetail;
  payload: TreePayload;
  context: DisplayContext;
}) {
  const entries = useMemo<Entry[]>(() => {
    const person = data.person;
    const out: Entry[] = [];
    const birthYear = person.birthDate?.year ?? null;
    const ageAt = (date: AmbiguousDate) =>
      birthYear && date.year >= birthYear ? date.year - birthYear : null;
    const placeName = (id: string | null | undefined) =>
      id ? (data.places.find((place) => place.id === id)?.name ?? null) : null;
    const nameFor = (id: string | null | undefined) => {
      const found = id ? payload.persons.find((candidate) => candidate.id === id) : null;
      return found ? nameOf(found, context) || m.unnamed() : m.unnamed();
    };

    if (person.birthDate) {
      out.push({
        key: 'birth',
        date: person.birthDate as AmbiguousDate,
        sort: dateSortKey(person.birthDate as AmbiguousDate),
        label: m.event_birth(),
        title: placeName(person.birthPlaceId) ?? m.event_birth(),
        tone: 'var(--color-kind-birth)',
      });
    }

    for (const spouse of data.spouses) {
      const partnerName = nameFor(spouse.personId);
      if (spouse.startDate) {
        const date = spouse.startDate as AmbiguousDate;
        out.push({
          key: `marriage-${spouse.unionId}`,
          date,
          sort: dateSortKey(date),
          label: m.event_marriage(),
          title: partnerName,
          tone: 'var(--color-kind-marriage)',
          age: ageAt(date),
        });
      }
      if (spouse.endDate && spouse.endReason) {
        const date = spouse.endDate as AmbiguousDate;
        out.push({
          key: `separation-${spouse.unionId}`,
          date,
          sort: dateSortKey(date),
          label: m.event_separation(),
          title: partnerName,
          tone: 'var(--color-kind-separation)',
          age: ageAt(date),
        });
      }
    }

    // 子の誕生も、その人の人生の出来事として並べる。
    for (const child of data.children) {
      const found = payload.persons.find((candidate) => candidate.id === child.personId);
      if (!found?.birthYear || !found.birthSort) continue;
      const date: AmbiguousDate = {
        year: found.birthYear,
        qualifier: 'exact',
        calendar: 'gregorian',
      };
      out.push({
        key: `child-${child.personId}`,
        date,
        sort: found.birthSort,
        label: m.event_child_birth(),
        title: nameOf(found, context) || m.unnamed(),
        tone: 'var(--color-kind-birth)',
        age: ageAt(date),
      });
    }

    for (const fact of data.facts) {
      if (!fact.fromDate) continue;
      const kind = (fact.kind as FactKind) ?? 'other';
      const date = fact.fromDate as AmbiguousDate;
      out.push({
        key: `fact-${fact.id}`,
        date,
        sort: dateSortKey(date),
        label: factKindLabel[kind]?.() ?? kind,
        title: fact.title,
        detail: [fact.detail, placeName(fact.placeId)].filter(Boolean).join(' · ') || null,
        tone: factTone[kind] ?? 'var(--color-kind-other)',
        age: ageAt(date),
      });
    }

    if (person.deathDate) {
      const date = person.deathDate as AmbiguousDate;
      out.push({
        key: 'death',
        date,
        sort: dateSortKey(date),
        label: m.event_death(),
        title: m.event_death(),
        tone: 'var(--color-kind-death)',
        age: ageAt(date),
      });
    }

    return out.sort((a, b) => a.sort - b.sort || (a.key < b.key ? -1 : 1));
  }, [data, payload, context]);

  if (entries.length === 0) return <EmptyState icon={<ScrollText />} title={m.record_empty()} />;

  return (
    <ol className="relative flex flex-col">
      <span
        className="absolute bottom-3 left-[5.25rem] top-3 w-px bg-gradient-to-b from-line via-line to-transparent"
        aria-hidden
      />
      {entries.map((entry) => (
        <li key={entry.key} className="grid grid-cols-[5.25rem_1fr] items-start gap-4 py-2.5">
          <div className="pt-0.5 text-right">
            <time
              dateTime={String(entry.date.year)}
              className="year block text-xs leading-5 text-ink"
            >
              {formatDate(entry.date, context)}
            </time>
            {entry.age !== undefined && entry.age !== null && (
              <span className="year block text-[0.6875rem] leading-4 text-subtle">
                {m.age_short({ age: entry.age })}
              </span>
            )}
          </div>
          <div className="relative pl-4">
            <span
              className="absolute left-[-5px] top-1.5 size-2.5 rounded-full ring-4 ring-surface"
              style={{ background: entry.tone }}
              aria-hidden
            />
            <p className="text-[0.95rem] leading-snug text-ink">{entry.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              {entry.label}
              {entry.detail && <span className="text-subtle"> · {entry.detail}</span>}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
