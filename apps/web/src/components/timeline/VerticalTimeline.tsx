import { toWareki } from '@family-tree/shared/pure';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TimelineEvent } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { EventCard } from './EventCard';
import { type Era, groupByYear, type PersonIndex } from './model';

/**
 * 縦に読む年表。元号ごとの章に分け、年を大きな明朝で置く。
 * PCでは右に10年ごとの目盛り（出来事の多さを棒で見せる）があり、たたくとその年代へ飛ぶ。
 */
export function VerticalTimeline({
  events,
  personById,
  context,
  eras,
}: {
  events: TimelineEvent[];
  personById: PersonIndex;
  context: DisplayContext;
  eras: Era[];
}) {
  const byYear = useMemo(() => groupByYear(events), [events]);
  const [activeDecade, setActiveDecade] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const decades = useMemo(() => {
    const counts = new Map<number, number>();
    for (const [year, items] of byYear) {
      const decade = Math.floor(year / 10) * 10;
      counts.set(decade, (counts.get(decade) ?? 0) + items.length);
    }
    return [...counts.entries()].sort((a, b) => a[0] - b[0]);
  }, [byYear]);
  const maxCount = Math.max(1, ...decades.map(([, count]) => count));

  // 今どの年代を読んでいるかを、右の目盛りに映す。年の行が入れ替わったら見張り直す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 行が描き直されたときに付け直す
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => Number((entry.target as HTMLElement).dataset.year))
          .sort((a, b) => a - b);
        if (visible.length > 0) setActiveDecade(Math.floor(visible[0]! / 10) * 10);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    for (const row of root.querySelectorAll('[data-year]')) observer.observe(row);
    return () => observer.disconnect();
  }, [byYear]);

  const eraOf = (year: number) => eras.find((era) => year >= era.start && year < era.end);
  const jumpTo = (decade: number) => {
    const target = byYear.find(([year]) => year >= decade)?.[0];
    if (target === undefined) return;
    document
      .getElementById(`year-${target}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  let previousEra: string | undefined;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_8.5rem]">
      <ol ref={list} data-timeline="vertical" className="relative">
        <span
          className="absolute bottom-0 left-[4.25rem] top-24 w-px bg-line sm:left-[7.25rem]"
          aria-hidden
        />
        {byYear.map(([year, yearEvents]) => {
          const era = eraOf(year);
          const chapter = era && era.key !== previousEra ? era : null;
          previousEra = era?.key;
          const wareki =
            context.locale === 'ja'
              ? toWareki({ year, month: 7, day: 1, qualifier: 'exact', calendar: 'gregorian' })
              : null;
          const eraCount = chapter
            ? events.filter(
                (event) => event.date.year >= chapter.start && event.date.year < chapter.end,
              ).length
            : 0;
          return (
            <li key={year} id={`year-${year}`} data-year={year} className="relative scroll-mt-28">
              {chapter && (
                <div
                  className="reveal relative mb-4 mt-10 flex items-end gap-4 first:mt-0 sm:pl-[8.5rem]"
                  data-tour="timeline-era"
                >
                  <p className="serif text-[2.75rem] leading-none text-ink md:text-[3.5rem]">
                    {chapter.label}
                  </p>
                  <p className="year pb-1.5 text-xs text-muted">
                    {chapter.start}–{Math.min(chapter.end - 1, new Date().getFullYear())}
                    <span className="mx-1.5">·</span>
                    {m.timeline_count({ count: eraCount })}
                  </p>
                </div>
              )}
              <div className="grid grid-cols-[4.25rem_1fr] gap-x-5 py-3 sm:grid-cols-[7.25rem_1fr]">
                <div className="relative sticky top-24 self-start pr-3 text-right">
                  <span
                    className="absolute -right-[5px] top-2.5 size-2.5 rounded-full bg-ink ring-4 ring-paper"
                    aria-hidden
                  />
                  <h3 className="year serif text-[1.35rem] leading-none text-ink sm:text-[1.75rem]">
                    {year}
                  </h3>
                  {wareki && (
                    <p className="mt-1 text-[0.6875rem] text-subtle">
                      {wareki.era.name}
                      {wareki.year === 1 ? '元' : wareki.year}年
                    </p>
                  )}
                </div>
                <ul className="relative grid gap-2.5 xl:grid-cols-2">
                  {yearEvents.map((event) => (
                    <li key={event.id} className="reveal relative">
                      <EventCard event={event} personById={personById} context={context} />
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ol>

      <nav aria-label={m.timeline_decades()} className="hidden lg:block">
        <ol className="sticky top-24 flex flex-col gap-0.5">
          {decades.map(([decade, count]) => (
            <li key={decade}>
              <button
                type="button"
                onClick={() => jumpTo(decade)}
                aria-current={activeDecade === decade ? 'true' : undefined}
                className={cn(
                  'group flex w-full items-center gap-2 rounded-[8px] px-2 py-1 text-left transition-colors hover:bg-sunken/70',
                  activeDecade === decade ? 'text-ink' : 'text-subtle',
                )}
              >
                <span className="year w-10 text-xs">{decade}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                  <span
                    className={cn(
                      'block h-full rounded-full transition-colors',
                      activeDecade === decade ? 'bg-accent' : 'bg-branch group-hover:bg-muted',
                    )}
                    style={{ width: `${Math.max(8, (count / maxCount) * 100)}%` }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
