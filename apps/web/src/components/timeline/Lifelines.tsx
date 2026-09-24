import type { TreePayload, TreePerson } from '@family-tree/shared/pure';
import { toWareki } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
import { Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Button } from '@/components/ui/button';
import type { TimelineEvent } from '@/lib/api';
import { type DisplayContext, nameOf } from '@/lib/display';
import { useReducedMotion } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { Era } from './model';

const ROW = 34;
const NAME_COLUMN = 176;

interface Life {
  person: TreePerson;
  from: number;
  /** 亡くなった年。存命なら今年。 */
  to: number;
  /** 亡くなったことは分かっているが、年が分からない。 */
  openEnded: boolean;
  marks: { year: number; kind: 'marriage' | 'child' }[];
}

/**
 * 人生の帯。1人1本の横棒で、生まれてから亡くなるまで（存命なら今日まで）を描く。
 * 縦の線を動かすと「その年、誰が何歳だったか」が分かる。再生すると時代が流れていく。
 */
export function Lifelines({
  payload,
  events,
  context,
  eras,
  range,
  onlyIds,
}: {
  payload: TreePayload;
  events: TimelineEvent[];
  context: DisplayContext;
  eras: Era[];
  range: [number, number];
  /** 絞り込み（自分の家系だけ）。空なら全員。 */
  onlyIds: Set<string> | null;
}) {
  const [start, end] = range;
  const now = new Date().getFullYear();
  const reduced = useReducedMotion();
  const area = useRef<HTMLDivElement>(null);
  const [areaWidth, setAreaWidth] = useState(800);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(560);
  const [cursor, setCursor] = useState<number>(Math.min(now, Math.round((start + end) / 2)));
  const [playing, setPlaying] = useState(false);

  const lives = useMemo<Life[]>(() => {
    const marks = new Map<string, Life['marks']>();
    const push = (id: string, mark: Life['marks'][number]) => {
      const list = marks.get(id);
      if (list) list.push(mark);
      else marks.set(id, [mark]);
    };
    for (const event of events) {
      if (event.kind === 'marriage')
        for (const id of event.personIds) push(id, { year: event.date.year, kind: 'marriage' });
    }
    const birthYearOf = new Map(payload.persons.map((person) => [person.id, person.birthYear]));
    for (const union of payload.unions) {
      for (const child of union.children) {
        const year = birthYearOf.get(child.personId);
        if (!year) continue;
        for (const parent of [union.partnerAId, union.partnerBId])
          if (parent) push(parent, { year, kind: 'child' });
      }
    }
    return payload.persons
      .filter((person) => !!person.birthYear && (!onlyIds || onlyIds.has(person.id)))
      .map((person) => ({
        person,
        from: person.birthYear!,
        to: person.isLiving ? now : (person.deathYear ?? Math.min(now, person.birthYear! + 80)),
        openEnded: !person.isLiving && !person.deathYear,
        marks: marks.get(person.id) ?? [],
      }))
      .sort((a, b) => a.from - b.from || (a.person.id < b.person.id ? -1 : 1));
  }, [payload, events, onlyIds, now]);

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const measure = () => {
      setAreaWidth(Math.max(560, element.clientWidth - NAME_COLUMN - 24));
      setViewport(element.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const px = areaWidth / Math.max(1, end - start);
  const xOf = (year: number) => (year - start) * px;

  // 再生：1秒に6年ずつ進み、今年まで来たら止まる。
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (time: number) => {
      const delta = (time - last) / 1000;
      last = time;
      setCursor((current) => {
        const next = current + delta * 6;
        if (next >= now) {
          setPlaying(false);
          return now;
        }
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, now]);

  const year = Math.round(cursor);
  const alive = lives.filter((life) => life.from <= year && life.to >= year);
  const wareki =
    context.locale === 'ja'
      ? toWareki({ year, month: 7, day: 1, qualifier: 'exact', calendar: 'gregorian' })
      : null;
  const era = eras.find((candidate) => year >= candidate.start && year < candidate.end);

  const setFromPointer = useCallback(
    (clientX: number) => {
      const element = area.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const x = clientX - rect.left + element.scrollLeft - NAME_COLUMN;
      setCursor(Math.min(now, Math.max(start, start + x / px)));
    },
    [px, start, now],
  );

  const firstRow = Math.max(0, Math.floor((scrollTop - 48) / ROW) - 4);
  const lastRow = Math.min(lives.length, Math.ceil((scrollTop + viewport) / ROW) + 4);
  const decades: number[] = [];
  for (let decade = Math.ceil(start / 10) * 10; decade <= end; decade += 10) decades.push(decade);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-card border border-hairline bg-surface px-4 py-3 shadow-soft dark:border-line">
        <Button
          variant="primary"
          size="sm"
          disabled={reduced}
          onClick={() => {
            if (!playing && cursor >= now - 1) setCursor(start);
            setPlaying((value) => !value);
          }}
          aria-label={playing ? m.timeline_pause() : m.timeline_play()}
        >
          {playing ? (
            <Pause className="size-4" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
          {playing ? m.timeline_pause() : m.timeline_play()}
        </Button>
        <div className="flex items-baseline gap-3">
          <span className="year serif text-3xl leading-none text-ink">{year}</span>
          {wareki && (
            <span className="text-sm text-muted">
              {wareki.era.name}
              {wareki.year === 1 ? '元' : wareki.year}年
            </span>
          )}
          {!wareki && era && <span className="text-sm text-muted">{era.label}</span>}
        </div>
        <p className="text-sm text-muted">{m.lifelines_alive({ count: alive.length })}</p>
        <input
          type="range"
          aria-label={m.lifelines_year()}
          min={start}
          max={now}
          step={1}
          value={year}
          onChange={(event) => {
            setPlaying(false);
            setCursor(Number(event.target.value));
          }}
          className="min-w-[10rem] flex-1 accent-[var(--color-accent)]"
        />
      </div>

      <div
        ref={area}
        data-timeline="lifelines"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' && !playing) setFromPointer(event.clientX);
        }}
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse') setFromPointer(event.clientX);
        }}
        className="scroll-quiet relative h-[min(66dvh,42rem)] overflow-auto overscroll-contain rounded-card border border-hairline bg-surface shadow-soft dark:border-line"
      >
        <div
          className="relative"
          style={{ width: NAME_COLUMN + areaWidth + 24, height: 48 + lives.length * ROW + 16 }}
        >
          {/* 時代の帯と10年の線 */}
          <div
            className="pointer-events-none absolute inset-y-0"
            style={{ left: NAME_COLUMN, width: areaWidth }}
          >
            {eras.map((candidate, index) => {
              const left = Math.max(0, xOf(candidate.start));
              const right = Math.min(areaWidth, xOf(candidate.end));
              if (right <= left) return null;
              return (
                <span
                  key={candidate.key}
                  className={cn('absolute inset-y-0', index % 2 === 0 ? 'bg-sunken/60' : '')}
                  style={{ left, width: right - left }}
                />
              );
            })}
            {decades.map((decade) => (
              <span
                key={decade}
                className="absolute inset-y-0 w-px bg-line/70"
                style={{ left: xOf(decade) }}
              />
            ))}
          </div>

          {/* 見出し（年と時代） */}
          <div className="sticky top-0 z-20 h-12 border-b border-line bg-surface/85 backdrop-blur-sm">
            <div className="absolute inset-y-0" style={{ left: NAME_COLUMN, width: areaWidth }}>
              {eras.map((candidate) => {
                const left = Math.max(0, xOf(candidate.start));
                const right = Math.min(areaWidth, xOf(candidate.end));
                if (right - left < 24) return null;
                return (
                  <span
                    key={candidate.key}
                    className="serif absolute top-1 truncate px-1.5 text-xs text-muted"
                    style={{ left, width: right - left }}
                  >
                    {candidate.label}
                  </span>
                );
              })}
              {decades.map((decade) => (
                <span
                  key={decade}
                  className="year absolute bottom-1.5 -translate-x-1/2 text-[0.6875rem] text-muted"
                  style={{ left: xOf(decade) }}
                >
                  {decade}
                </span>
              ))}
            </div>
          </div>

          {/* 今の年の線 */}
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-30"
            style={{ left: NAME_COLUMN + xOf(cursor) }}
            aria-hidden
          >
            <span className="absolute inset-y-0 w-px bg-accent" />
            <span className="year sticky top-1 -ml-5 inline-block rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-medium text-on-accent shadow-soft">
              {year}
            </span>
          </div>

          <ol>
            {lives.slice(firstRow, lastRow).map((life, offset) => {
              const index = firstRow + offset;
              const top = 48 + index * ROW;
              const isAlive = life.from <= year && life.to >= year;
              const age = year - life.from;
              const left = xOf(life.from);
              const barWidth = Math.max(4, xOf(life.to) - left);
              const name = nameOf(life.person, context) || m.unnamed();
              return (
                <li
                  key={life.person.id}
                  className="absolute inset-x-0"
                  style={{ top, height: ROW }}
                >
                  <Link
                    to="/"
                    search={{ person: life.person.id }}
                    className="sticky left-0 z-10 flex h-full items-center gap-2 bg-surface/90 pl-3 pr-2 backdrop-blur-sm"
                    style={{ width: NAME_COLUMN }}
                  >
                    <PersonAvatar person={life.person} locale={context.locale} size={22} />
                    <span
                      className={cn(
                        'serif truncate text-[0.8125rem] transition-colors',
                        isAlive ? 'text-ink' : 'text-subtle',
                      )}
                    >
                      {name}
                    </span>
                  </Link>
                  <div
                    className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-full transition-opacity duration-300"
                    style={{
                      left: NAME_COLUMN + left,
                      width: barWidth,
                      opacity: isAlive ? 1 : 0.38,
                      background: life.person.isLiving
                        ? 'color-mix(in oklab, var(--color-accent) 30%, var(--color-surface))'
                        : 'color-mix(in oklab, var(--color-kind-death) 26%, var(--color-surface))',
                      boxShadow: `inset 0 0 0 1px ${
                        life.person.isLiving
                          ? 'color-mix(in oklab, var(--color-accent) 55%, transparent)'
                          : 'color-mix(in oklab, var(--color-kind-death) 45%, transparent)'
                      }`,
                      maskImage: life.openEnded
                        ? 'linear-gradient(90deg, black 70%, transparent)'
                        : undefined,
                    }}
                    title={`${name} ${life.from}–${life.person.isLiving ? '' : life.openEnded ? '?' : life.to}`}
                  >
                    {life.marks.map((mark, markIndex) => (
                      <span
                        // 同じ年に子が2人（双子など）のこともあるので、順番も合わせて見分ける。
                        // biome-ignore lint/suspicious/noArrayIndexKey: 印の並びは描くたびに同じ
                        key={`${mark.kind}-${mark.year}-${markIndex}`}
                        className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                        style={{
                          left: xOf(mark.year) - left,
                          background:
                            mark.kind === 'marriage'
                              ? 'var(--color-kind-marriage)'
                              : 'var(--color-ink)',
                          opacity: mark.kind === 'child' ? 0.45 : 1,
                        }}
                      />
                    ))}
                  </div>
                  {isAlive && (
                    <span
                      className="year pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 rounded-full bg-ink px-1.5 text-[0.625rem] leading-4 text-paper"
                      style={{ left: NAME_COLUMN + xOf(cursor) + 6 }}
                    >
                      {m.age_short({ age })}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-full bg-[color-mix(in_oklab,var(--color-accent)_30%,var(--color-surface))] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]" />
          {m.lifelines_living()}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-full bg-[color-mix(in_oklab,var(--color-kind-death)_26%,var(--color-surface))]" />
          {m.lifelines_passed()}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-kind-marriage" />
          {m.event_marriage()}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-ink/45" />
          {m.event_child_birth()}
        </span>
      </p>
    </div>
  );
}
