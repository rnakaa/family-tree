import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { SegmentedControl, Spinner } from '@/components/ui/misc';
import { api, type TimelineEvent, type TimelineKind } from '@/lib/api';
import { avatarTone, type DisplayContext, formatDate, initialOf, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { PageShell } from './PageShell';

const kindLabel: Record<TimelineKind, () => string> = {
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

/** 出来事の種類ごとの点の色。家系図の線と同じ静けさを保つ。 */
const kindTone: Record<TimelineKind, string> = {
  birth: 'bg-accent',
  death: 'bg-muted',
  marriage: 'bg-accent',
  separation: 'bg-muted',
  education: 'bg-line',
  occupation: 'bg-line',
  residence: 'bg-line',
  certification: 'bg-line',
  other: 'bg-line',
};

/** 一族の年表（要件 6章「年表表示」）。 */
export function TimelinePage() {
  const [settings] = useDisplaySettings();
  const context: DisplayContext = {
    locale: getLocale() as DisplayContext['locale'],
    calendar: settings.calendar,
  };
  const [kinds, setKinds] = useState<Set<TimelineKind>>(new Set());
  // 既定は横。年が左から右へ流れ、同じ年の出来事は縦に積む。
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');

  const timeline = useQuery({ queryKey: ['timeline'], queryFn: api.timeline, staleTime: 60_000 });
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  const personById = useMemo(
    () => new Map((tree.data?.persons ?? []).map((person) => [person.id, person])),
    [tree.data],
  );

  const events = useMemo(() => {
    const all = timeline.data?.events ?? [];
    return kinds.size === 0 ? all : all.filter((event) => kinds.has(event.kind));
  }, [timeline.data, kinds]);

  // 年ごとにまとめる。同じ年の中は古い順のまま。
  const byYear = useMemo(() => {
    const groups = new Map<number, TimelineEvent[]>();
    for (const event of events) {
      const list = groups.get(event.date.year);
      if (list) list.push(event);
      else groups.set(event.date.year, [event]);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [events]);

  const availableKinds = useMemo(() => {
    const seen = new Set<TimelineKind>();
    for (const event of timeline.data?.events ?? []) seen.add(event.kind);
    return [...seen];
  }, [timeline.data]);

  const toggle = (kind: TimelineKind) =>
    setKinds((previous) => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  if (timeline.isLoading || tree.isLoading) {
    return (
      <PageShell title={m.timeline_title()}>
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      </PageShell>
    );
  }

  if (timeline.isError) {
    return (
      <PageShell title={m.timeline_title()}>
        <EmptyNote>{m.error_offline()}</EmptyNote>
        <Button className="mt-4" onClick={() => timeline.refetch()}>
          {m.retry()}
        </Button>
      </PageShell>
    );
  }

  return (
    <PageShell
      title={m.timeline_title()}
      lead={m.timeline_lead()}
      wide={layout === 'horizontal'}
      actions={
        <div className="flex items-center gap-3">
          <span className="year hidden text-sm text-muted sm:block">
            {m.timeline_count({ count: events.length })}
          </span>
          <SegmentedControl
            label={m.timeline_horizontal()}
            value={layout}
            onChange={setLayout}
            options={[
              { value: 'horizontal', label: m.timeline_horizontal() },
              { value: 'vertical', label: m.timeline_vertical() },
            ]}
          />
        </div>
      }
    >
      {availableKinds.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-1.5">
          {availableKinds.map((kind) => {
            const active = kinds.size === 0 || kinds.has(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={kinds.has(kind)}
                onClick={() => toggle(kind)}
                className={cn(
                  'min-h-8 rounded-full border px-3 text-xs transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line text-muted hover:text-ink',
                )}
              >
                {kindLabel[kind]()}
              </button>
            );
          })}
        </div>
      )}

      {byYear.length === 0 ? (
        <EmptyNote>{m.timeline_empty()}</EmptyNote>
      ) : layout === 'horizontal' ? (
        <HorizontalTimeline byYear={byYear} context={context} personById={personById} />
      ) : (
        <ol className="relative">
          {/* 縦の一本線。年ごとの区切りはこの線の上に置く。 */}
          <span
            className="absolute bottom-2 left-[4.25rem] top-2 w-px bg-line sm:left-24"
            aria-hidden
          />
          {byYear.map(([year, yearEvents]) => (
            <li key={year} className="relative">
              <h2 className="year sticky top-[3.6rem] z-10 -mx-1 bg-paper/90 py-1 pl-1 text-sm text-muted backdrop-blur">
                {year}
              </h2>
              <ul className="flex flex-col">
                {yearEvents.map((event) => (
                  <TimelineRow
                    key={event.id}
                    event={event}
                    context={context}
                    personById={personById}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </PageShell>
  );
}

function TimelineRow({
  event,
  context,
  personById,
}: {
  event: TimelineEvent;
  context: DisplayContext;
  personById: Map<string, NonNullable<ReturnType<typeof Map.prototype.get>>>;
}) {
  const people = event.personIds
    .map((id) => personById.get(id))
    .filter((person): person is NonNullable<typeof person> => !!person);
  const names = people.map((person) => nameOf(person, context) || m.unnamed()).join(' ・ ');
  // 住まいの見出しは地名そのものになることが多いので、同じなら一度だけ出す。
  const detail = [...new Set([event.title, event.placeName].filter(Boolean))].join(' · ');

  return (
    <li className="relative grid grid-cols-[4.25rem_1fr] items-start gap-3 py-2 sm:grid-cols-[6rem_1fr]">
      <time
        dateTime={String(event.date.year)}
        className="year pt-1 text-right text-xs leading-5 text-muted"
      >
        {formatDate(event.date as never, context)}
      </time>
      <div className="relative pl-5">
        <span
          className={cn('absolute left-[-3.5px] top-2.5 size-2 rounded-full', kindTone[event.kind])}
          aria-hidden
        />
        <div className="flex flex-wrap items-baseline gap-x-2">
          {people.map((person) => {
            const tone = avatarTone(person.id);
            return (
              <Link
                key={person.id}
                to="/"
                search={{ person: person.id }}
                className="inline-flex items-center gap-1.5 text-ink hover:text-accent"
              >
                {person.avatarUrl ? (
                  <img src={person.avatarUrl} alt="" className="size-5 rounded-full object-cover" />
                ) : (
                  <span
                    className="serif grid size-5 place-items-center rounded-full text-[0.625rem]"
                    style={{ background: tone.background, color: tone.color }}
                    aria-hidden
                  >
                    {initialOf(person, context.locale)}
                  </span>
                )}
                <span className="serif text-[0.95rem]">
                  {nameOf(person, context) || m.unnamed()}
                </span>
              </Link>
            );
          })}
          {people.length === 0 && <span className="serif text-[0.95rem] text-muted">{names}</span>}
          <span className="text-sm text-muted">{kindLabel[event.kind]()}</span>
        </div>
        {detail && <p className="mt-0.5 text-xs text-muted">{detail}</p>}
      </div>
    </li>
  );
}

type PersonIndex = Map<string, NonNullable<ReturnType<typeof Map.prototype.get>>>;

/**
 * 横に流れる年表。年ごとの列を左から右へ並べ、同じ年の出来事は縦に積む。
 * 家系図と同じく、指でもマウスでも横にスクロールできる。
 */
function HorizontalTimeline({
  byYear,
  context,
  personById,
}: {
  byYear: [number, TimelineEvent[]][];
  context: DisplayContext;
  personById: PersonIndex;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  // 縦ホイールでも横に動くようにする（マウスだけの環境で詰まらないため）。
  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const element = scroller.current;
    if (!element) return;
    element.scrollLeft += event.deltaY;
  };

  return (
    <div>
      <p className="mb-2 text-xs text-muted">{m.timeline_scroll_hint()}</p>
      <section
        ref={scroller}
        onWheel={onWheel}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 横スクロールする領域は、キーボードだけで使う人が中を動かせるように焦点を受け取る必要がある
        tabIndex={0}
        aria-label={m.timeline_title()}
        // 出来事の多い年に合わせて縦に伸びてしまうので、高さを決めて中で収める。
        className="max-h-[min(62dvh,34rem)] overflow-auto overscroll-x-contain rounded-[--radius-card] border border-line bg-surface"
      >
        {/* 年の目盛り。列の先頭にそろえる。 */}
        <ol className="flex min-w-max items-start gap-4 p-4">
          {byYear.map(([year, yearEvents]) => (
            <li key={year} className="flex w-56 shrink-0 flex-col gap-2">
              <div className="sticky top-0 flex items-center gap-2">
                <span className="year text-sm font-medium text-ink">{year}</span>
                <span className="h-px flex-1 bg-line" aria-hidden />
              </div>
              <ul className="flex flex-col gap-2">
                {yearEvents.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    context={context}
                    personById={personById}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function EventCard({
  event,
  context,
  personById,
}: {
  event: TimelineEvent;
  context: DisplayContext;
  personById: PersonIndex;
}) {
  const people = event.personIds
    .map((id) => personById.get(id))
    .filter((person): person is NonNullable<typeof person> => !!person);
  const detail = [...new Set([event.title, event.placeName].filter(Boolean))].join(' · ');

  return (
    <li className="rounded-[--radius-button] border border-line bg-paper px-3 py-2">
      <div className="flex items-center gap-1.5">
        <span className={cn('size-1.5 shrink-0 rounded-full', kindTone[event.kind])} aria-hidden />
        <time dateTime={String(event.date.year)} className="year text-xs text-muted">
          {formatDate(event.date as never, context)}
        </time>
      </div>
      <div className="mt-1 flex flex-col gap-0.5">
        {people.map((person) => (
          <Link
            key={person.id}
            to="/"
            search={{ person: person.id }}
            className="serif truncate text-[0.95rem] text-ink hover:text-accent"
          >
            {nameOf(person, context) || m.unnamed()}
          </Link>
        ))}
        <span className="text-xs text-muted">{kindLabel[event.kind]()}</span>
        {detail && <span className="truncate text-xs text-muted">{detail}</span>}
      </div>
    </li>
  );
}
