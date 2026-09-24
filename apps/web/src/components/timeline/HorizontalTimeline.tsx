import type { AmbiguousDate } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
import { ChevronsLeft, ChevronsRight, Maximize2, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Hint } from '@/components/ui/misc';
import type { TimelineEvent } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { EventCard } from './EventCard';
import { type Era, kindColor, kindLabel, type PersonIndex, peopleOf } from './model';

const MIN_PX = 5;
const MAX_PX = 320;
/** この幅より広いと出来事をカードで、狭いと顔だけで、もっと狭いと点で見せる。 */
const CARD_PX = 176;
const CHIP_PX = 36;
const HEADER = 64;
/** 左右の余白。最初の年の数字が端で切れないように。 */
const PAD = 28;

const eraTints = [
  'color-mix(in oklab, var(--color-kind-education) 9%, transparent)',
  'color-mix(in oklab, var(--color-kind-occupation) 9%, transparent)',
  'color-mix(in oklab, var(--color-accent) 9%, transparent)',
  'color-mix(in oklab, var(--color-kind-marriage) 9%, transparent)',
  'color-mix(in oklab, var(--color-kind-certification) 9%, transparent)',
  'color-mix(in oklab, var(--color-kind-residence) 9%, transparent)',
];

/**
 * 横に流れる年表。1年の幅が時間の長さに比例するので、空白の時代も空白として見える。
 * 拡大するとカード、縮めると顔、もっと縮めると点になる（地図の縮尺のように細かさが変わる）。
 * ドラッグ・ホイール・ピンチ・下の全体図で動かせる。
 */
export function HorizontalTimeline({
  events,
  personById,
  context,
  eras,
  range,
}: {
  events: TimelineEvent[];
  personById: PersonIndex;
  context: DisplayContext;
  eras: Era[];
  range: [number, number];
}) {
  const [start, end] = range;
  const years = end - start;
  const scroller = useRef<HTMLElement>(null);
  const [px, setPx] = useState(64);
  const [view, setView] = useState({ left: 0, width: 1000 });
  const pendingScroll = useRef<number | null>(null);

  const byYear = useMemo(() => {
    const map = new Map<number, TimelineEvent[]>();
    for (const event of events) {
      const list = map.get(event.date.year);
      if (list) list.push(event);
      else map.set(event.date.year, [event]);
    }
    return map;
  }, [events]);
  const maxPerYear = Math.max(1, ...[...byYear.values()].map((list) => list.length));

  const level = px >= CARD_PX ? 'cards' : px >= CHIP_PX ? 'chips' : 'dots';
  const itemHeight =
    level === 'cards' ? 112 : level === 'chips' ? 34 : Math.max(5, Math.min(9, px - 2)) + 2;
  const contentHeight = HEADER + 16 + maxPerYear * itemHeight + 24;
  const width = years * px + PAD * 2;
  const xOf = (year: number) => PAD + (year - start) * px;

  const measure = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    setView({ left: element.scrollLeft, width: element.clientWidth });
  }, []);

  useEffect(() => {
    measure();
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  // 最初は一族の歴史がまるごと1画面に収まる縮尺で開く（点の積み重ねが、出来事の多い時代を見せる）。
  const fitted = useRef(false);
  const fitAll = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const next = Math.min(
      64,
      Math.max(MIN_PX, (element.clientWidth - PAD * 2) / Math.max(1, years)),
    );
    pendingScroll.current = 0;
    setPx(next);
  }, [years]);
  useLayoutEffect(() => {
    if (fitted.current) return;
    fitted.current = true;
    fitAll();
  }, [fitAll]);

  // 拡大したあとの位置合わせは、描き直しの直後に行う（先にやると幅が足りずに止まる）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 拡大率が変わって描き直した直後に動かしたい
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && pendingScroll.current !== null) {
      element.scrollLeft = pendingScroll.current;
      pendingScroll.current = null;
      measure();
    }
  }, [px, measure]);

  const zoomAt = useCallback((factor: number, clientX?: number) => {
    const element = scroller.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const x = clientX !== undefined ? clientX - rect.left : element.clientWidth / 2;
    setPx((current) => {
      const next = Math.min(MAX_PX, Math.max(MIN_PX, current * factor));
      const yearAt = (element.scrollLeft + x - PAD) / current;
      pendingScroll.current = Math.max(0, yearAt * next + PAD - x);
      return next;
    });
  }, []);

  // Ctrl/⌘ + ホイール（トラックパッドのピンチも同じ）で拡大、ふつうのホイールは横に流す。
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX);
      } else if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        element.scrollLeft += event.deltaY;
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ドラッグで動かす。指2本ならピンチで拡大。少しでも動いたら、そのあとのクリックは無視する。
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let startDistance = 0;
    let startScroll = { left: 0, top: 0 };
    let origin = { x: 0, y: 0 };
    let moved = false;

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      origin = { x: event.clientX, y: event.clientY };
      startScroll = { left: element.scrollLeft, top: element.scrollTop };
      moved = false;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        startDistance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      }
    };
    const onMove = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (startDistance > 0 && Math.abs(distance - startDistance) > 8) {
          zoomAt(distance / startDistance, (a!.x + b!.x) / 2);
          startDistance = distance;
          moved = true;
        }
        return;
      }
      // タッチは端末のスクロールに任せる。マウスとペンだけドラッグで動かす。
      if (event.pointerType === 'touch') return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      element.scrollLeft = startScroll.left - dx;
      element.scrollTop = startScroll.top - dy;
      element.dataset.dragging = 'true';
    };
    const onUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) startDistance = 0;
      delete element.dataset.dragging;
    };
    const onClick = (event: MouseEvent) => {
      if (moved) {
        event.preventDefault();
        event.stopPropagation();
        moved = false;
      }
    };
    element.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    element.addEventListener('click', onClick, true);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      element.removeEventListener('click', onClick, true);
    };
  }, [zoomAt]);

  // 画面に入っている年だけを描く（3,000人・数千件でも軽く保つ）。
  const firstVisible = Math.max(0, Math.floor((view.left - PAD) / px) - 2);
  const lastVisible = Math.min(years, Math.ceil((view.left + view.width - PAD) / px) + 2);
  const visibleYears: number[] = [];
  for (let index = firstVisible; index <= lastVisible; index++) visibleYears.push(start + index);

  const tickEvery = px >= 40 ? 1 : px >= 14 ? 5 : 10;
  const labelEvery = px >= 56 ? 1 : px >= 20 ? 5 : px >= 9 ? 10 : 20;

  const scrollToYear = (year: number) => {
    const element = scroller.current;
    if (!element) return;
    element.scrollTo({ left: xOf(year) - element.clientWidth / 2, behavior: 'smooth' });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">{m.timeline_scroll_hint()}</p>
        <div className="flex items-center gap-1 rounded-[12px] border border-line bg-surface p-1 shadow-xs">
          <Hint label={m.timeline_to_start()}>
            <button
              type="button"
              aria-label={m.timeline_to_start()}
              onClick={() => scroller.current?.scrollTo({ left: 0, behavior: 'smooth' })}
              className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-sunken hover:text-ink"
            >
              <ChevronsLeft className="size-4" aria-hidden />
            </button>
          </Hint>
          <Hint label={m.tree_zoom_out()}>
            <button
              type="button"
              aria-label={m.tree_zoom_out()}
              onClick={() => zoomAt(0.7)}
              className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-sunken hover:text-ink"
            >
              <Minus className="size-4" aria-hidden />
            </button>
          </Hint>
          <input
            type="range"
            aria-label={m.timeline_zoom()}
            min={Math.log(MIN_PX)}
            max={Math.log(MAX_PX)}
            step={0.01}
            value={Math.log(px)}
            onChange={(event) => zoomAt(Math.exp(Number(event.target.value)) / px)}
            className="w-24 accent-[var(--color-accent)] sm:w-32"
          />
          <Hint label={m.tree_zoom_in()}>
            <button
              type="button"
              aria-label={m.tree_zoom_in()}
              onClick={() => zoomAt(1.4)}
              className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-sunken hover:text-ink"
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </Hint>
          <Hint label={m.timeline_fit()}>
            <button
              type="button"
              aria-label={m.timeline_fit()}
              onClick={fitAll}
              className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-sunken hover:text-ink"
            >
              <Maximize2 className="size-4" aria-hidden />
            </button>
          </Hint>
          <Hint label={m.timeline_to_now()}>
            <button
              type="button"
              aria-label={m.timeline_to_now()}
              onClick={() => scroller.current?.scrollTo({ left: width, behavior: 'smooth' })}
              className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-sunken hover:text-ink"
            >
              <ChevronsRight className="size-4" aria-hidden />
            </button>
          </Hint>
        </div>
      </div>

      <section
        ref={scroller}
        onScroll={measure}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 横スクロールする領域は、キーボードだけで使う人が中を動かせるように焦点を受け取る必要がある
        tabIndex={0}
        aria-label={m.timeline_title()}
        data-timeline="horizontal"
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') zoomAt(1.25);
          if (event.key === '-') zoomAt(0.8);
        }}
        className="scroll-quiet relative max-h-[min(64dvh,40rem)] cursor-grab touch-pan-x touch-pan-y overflow-auto overscroll-contain rounded-card border border-hairline bg-surface shadow-soft data-[dragging=true]:cursor-grabbing data-[dragging=true]:select-none dark:border-line"
      >
        <div className="relative" style={{ width, height: contentHeight }}>
          {/* 時代の帯 */}
          {eras.map((era, index) => {
            const left = Math.max(PAD, xOf(era.start));
            const right = Math.min(width - PAD, xOf(era.end));
            if (right <= left) return null;
            return (
              <div
                key={era.key}
                className="absolute inset-y-0"
                style={{ left, width: right - left, background: eraTints[index % eraTints.length] }}
                aria-hidden
              />
            );
          })}

          {/* 目盛り（上の段に時代の名前、下の段に年） */}
          <div
            className="sticky top-0 z-10 h-16 border-b border-line bg-surface/75 backdrop-blur-sm"
            style={{ width }}
          >
            {eras.map((era) => {
              const left = Math.max(PAD, xOf(era.start));
              const right = Math.min(width - PAD, xOf(era.end));
              if (right - left < 20) return null;
              return (
                <div
                  key={era.key}
                  className="absolute top-0 h-6 border-l border-line"
                  style={{ left, width: right - left }}
                  aria-hidden
                >
                  <span className="serif sticky left-0 inline-block whitespace-nowrap px-2 pt-1 text-[0.8125rem] text-ink">
                    {era.label}
                  </span>
                </div>
              );
            })}
            {visibleYears
              .filter((year) => (year - start) % tickEvery === 0 || year % 10 === 0)
              .map((year) => {
                const decade = year % 10 === 0;
                const label = year % labelEvery === 0;
                return (
                  <div key={year} className="absolute bottom-0" style={{ left: xOf(year) }}>
                    <span
                      className={cn(
                        'absolute bottom-0 w-px',
                        decade ? 'h-4 bg-muted' : 'h-2 bg-branch',
                      )}
                      aria-hidden
                    />
                    {label && (
                      <span
                        className={cn(
                          'year absolute bottom-4 -translate-x-1/2 whitespace-nowrap',
                          decade
                            ? 'text-[0.8125rem] font-medium text-ink'
                            : 'text-[0.6875rem] text-muted',
                        )}
                      >
                        {year}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>

          {/* 10年ごとの縦線 */}
          {visibleYears
            .filter((year) => year % 10 === 0)
            .map((year) => (
              <span
                key={`line-${year}`}
                className="absolute bottom-0 w-px bg-line/70"
                style={{ left: xOf(year), top: HEADER }}
                aria-hidden
              />
            ))}

          {/* 出来事 */}
          <ol className="absolute inset-x-0" style={{ top: HEADER + 12 }}>
            {visibleYears.map((year) => {
              const list = byYear.get(year);
              if (!list) return null;
              return (
                <li
                  key={year}
                  data-year={year}
                  className="absolute top-0 flex flex-col"
                  style={{
                    left: xOf(year) + (level === 'cards' ? 6 : 0),
                    width: level === 'cards' ? px - 12 : px,
                    gap: level === 'dots' ? 2 : level === 'chips' ? 4 : 8,
                    alignItems: level === 'cards' ? 'stretch' : 'center',
                  }}
                >
                  {level === 'cards' && (
                    <span className="year px-1 text-[0.6875rem] font-medium text-muted">
                      {year}
                    </span>
                  )}
                  {list.map((event) =>
                    level === 'cards' ? (
                      <EventCard
                        key={event.id}
                        event={event}
                        personById={personById}
                        context={context}
                        showDate={false}
                      />
                    ) : level === 'chips' ? (
                      <EventChip
                        key={event.id}
                        event={event}
                        personById={personById}
                        context={context}
                        wide={px >= 96}
                      />
                    ) : (
                      <span
                        key={event.id}
                        title={`${event.date.year} ${kindLabel[event.kind]()}`}
                        className="block shrink-0 rounded-full"
                        style={{
                          width: Math.max(4, Math.min(9, px - 2)),
                          height: Math.max(4, Math.min(9, px - 2)),
                          background: kindColor[event.kind],
                        }}
                      />
                    ),
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <Overview
        byYear={byYear}
        eras={eras}
        range={range}
        view={{ left: view.left / Math.max(1, width), width: view.width / Math.max(1, width) }}
        onJump={scrollToYear}
      />
    </div>
  );
}

/** 顔だけの小さな札。名前と日付は、触れると出る。 */
function EventChip({
  event,
  personById,
  context,
  wide,
}: {
  event: TimelineEvent;
  personById: PersonIndex;
  context: DisplayContext;
  wide: boolean;
}) {
  const person = peopleOf(event, personById)[0];
  if (!person) return null;
  const name = nameOf(person, context) || m.unnamed();
  const label = `${name} · ${kindLabel[event.kind]()} · ${formatDate(event.date as AmbiguousDate, context)}`;
  return (
    <Link
      to="/"
      search={{ person: person.id }}
      title={label}
      aria-label={label}
      className={cn(
        'group flex shrink-0 items-center gap-1.5 rounded-full bg-surface p-0.5 shadow-xs transition-transform hover:z-10 hover:scale-110',
        wide ? 'w-[calc(100%-6px)] pr-2' : '',
      )}
      style={{ boxShadow: `0 0 0 2px ${kindColor[event.kind]}` }}
    >
      <PersonAvatar person={person} locale={context.locale} size={26} />
      {wide && <span className="serif truncate text-xs text-ink">{name}</span>}
    </Link>
  );
}

/**
 * 全体図。1年ごとの出来事の数を細い棒で見せ、いま見ている範囲を枠で示す。
 * たたく・なぞると、その年へ移る。
 */
function Overview({
  byYear,
  eras,
  range,
  view,
  onJump,
}: {
  byYear: Map<number, TimelineEvent[]>;
  eras: Era[];
  range: [number, number];
  view: { left: number; width: number };
  onJump: (year: number) => void;
}) {
  const [start, end] = range;
  const years = end - start;
  const max = Math.max(1, ...[...byYear.values()].map((list) => list.length));
  const center = Math.round(start + (view.left + view.width / 2) * years);

  return (
    <div className="relative h-12 select-none overflow-hidden rounded-[12px] border border-line bg-surface has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)]">
      {eras.map((era, index) => {
        const left = Math.max(0, (era.start - start) / years);
        const right = Math.min(1, (era.end - start) / years);
        if (right <= left) return null;
        return (
          <span
            key={era.key}
            className="absolute inset-y-0 border-l border-line/80"
            style={{
              left: `${left * 100}%`,
              width: `${(right - left) * 100}%`,
              background: eraTints[index % eraTints.length],
            }}
          >
            <span className="absolute left-1.5 top-1 text-[0.625rem] text-muted">{era.label}</span>
          </span>
        );
      })}
      <svg
        className="absolute inset-x-0 bottom-0 h-7 w-full"
        viewBox={`0 0 ${years} 10`}
        preserveAspectRatio="none"
        aria-hidden
      >
        {[...byYear.entries()].map(([year, list]) => (
          <rect
            key={year}
            x={year - start}
            width={0.8}
            y={10 - (list.length / max) * 10}
            height={(list.length / max) * 10}
            fill="var(--color-muted)"
            opacity={0.55}
          />
        ))}
      </svg>
      <span
        className="pointer-events-none absolute inset-y-0.5 rounded-[9px] border-2 border-accent bg-accent/10"
        style={{
          left: `${Math.max(0, view.left) * 100}%`,
          width: `${Math.min(1, view.width) * 100}%`,
        }}
        aria-hidden
      />
      {/* 触る・なぞる・矢印キーは、見えない本物のスライダーが受け持つ。 */}
      <input
        type="range"
        aria-label={m.timeline_overview()}
        min={start}
        max={end}
        step={1}
        value={center}
        onChange={(event) => onJump(Number(event.target.value))}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </div>
  );
}
