import type { AmbiguousDate, FactKind, TreePayload } from '@family-tree/shared/pure';
import { dateSortKey } from '@family-tree/shared/pure';
import { useMemo } from 'react';
import { EmptyNote } from '@/components/ui/card';
import type { PersonDetail } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { factKindLabel } from './FactsEditor';

interface Entry {
  key: string;
  date: AmbiguousDate;
  sort: number;
  label: string;
  title: string;
  detail?: string | null;
}

/**
 * その人の経歴書（要件 7章・12章）。
 * 誕生から旅立ちまで、日付のある記録を1本にまとめて年順に並べる。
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
    const placeName = (id: string | null | undefined) =>
      id ? (data.places.find((place) => place.id === id)?.name ?? null) : null;

    if (person.birthDate) {
      out.push({
        key: 'birth',
        date: person.birthDate as AmbiguousDate,
        sort: dateSortKey(person.birthDate as AmbiguousDate),
        label: m.event_birth(),
        title: placeName(person.birthPlaceId as string | null) ?? '',
      });
    }

    for (const spouse of data.spouses) {
      const partner = spouse.personId
        ? payload.persons.find((candidate) => candidate.id === spouse.personId)
        : null;
      const partnerName = partner ? nameOf(partner, context) || m.unnamed() : m.unnamed();
      if (spouse.startDate) {
        out.push({
          key: `marriage-${spouse.unionId}`,
          date: spouse.startDate as AmbiguousDate,
          sort: dateSortKey(spouse.startDate as AmbiguousDate),
          label: m.event_marriage(),
          title: partnerName,
        });
      }
      if (spouse.endDate && spouse.endReason) {
        out.push({
          key: `separation-${spouse.unionId}`,
          date: spouse.endDate as AmbiguousDate,
          sort: dateSortKey(spouse.endDate as AmbiguousDate),
          label: m.event_separation(),
          title: partnerName,
        });
      }
    }

    for (const fact of data.facts) {
      if (!fact.fromDate) continue;
      const kind = (fact.kind as FactKind) ?? 'other';
      out.push({
        key: `fact-${fact.id}`,
        date: fact.fromDate as AmbiguousDate,
        sort: dateSortKey(fact.fromDate as AmbiguousDate),
        label: factKindLabel[kind]?.() ?? kind,
        title: fact.title,
        detail: [fact.detail, placeName(fact.placeId)].filter(Boolean).join(' · ') || null,
      });
    }

    if (person.deathDate) {
      out.push({
        key: 'death',
        date: person.deathDate as AmbiguousDate,
        sort: dateSortKey(person.deathDate as AmbiguousDate),
        label: m.event_death(),
        title: placeName(person.deathPlaceId as string | null) ?? '',
      });
    }

    return out.sort((a, b) => a.sort - b.sort || (a.key < b.key ? -1 : 1));
  }, [data, payload, context]);

  if (entries.length === 0) return <EmptyNote>{m.record_empty()}</EmptyNote>;

  return (
    <ol className="relative flex flex-col">
      <span className="absolute bottom-2 left-[4.75rem] top-2 w-px bg-line" aria-hidden />
      {entries.map((entry) => (
        <li key={entry.key} className="grid grid-cols-[4.75rem_1fr] items-start gap-3 py-2">
          <time
            dateTime={String(entry.date.year)}
            className="year pt-0.5 text-right text-xs leading-5 text-muted"
          >
            {formatDate(entry.date, context)}
          </time>
          <div className="relative pl-5">
            <span
              className="absolute left-[-3.5px] top-2 size-2 rounded-full bg-accent"
              aria-hidden
            />
            <p className="text-[0.95rem] leading-snug text-ink">
              {entry.title || entry.label}
              {entry.title && <span className="ml-2 text-xs text-muted">{entry.label}</span>}
            </p>
            {entry.detail && <p className="mt-0.5 text-xs text-muted">{entry.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
