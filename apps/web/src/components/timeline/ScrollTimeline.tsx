import { ChevronFirst, ChevronLast } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Hint } from '@/components/ui/misc';
import type { TimelineEvent } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useCompact } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { EventStrip } from './EventStrip';
import type { PersonIndex } from './model';
import './scroll.css';
import {
  type Chapter,
  eraName,
  type Knot,
  layoutScroll,
  offsetAt,
  type RulerPart,
  readingAt,
  rulerAt,
  rulerOf,
  type YearBlock,
} from './scroll-layout';
import { sunago } from './sunago';
import { Tate } from './Tate';
import { type Reel, useScrollReel } from './useScrollReel';

/** 人のページから戻ったときに、読んでいたところから続ける。 */
const PLACE_KEY = 'family-tree.timeline-place';
/** scroll.css の寸法（rem）。天と地の縁、糸、出来事の上下のすきま。 */
const FRAME = 7.9;

interface Reading {
  era: string;
  year: number;
  eraYear: number | null;
}

/**
 * 巻物の年表。日本語は縦書きで、右の端が古く、左へ進むほど新しい。
 * 英語とロシア語は横書きのまま、左から右へ進む。
 * 両端の軸は、読み進めたぶんだけ片方が太くなり、もう片方が細くなる。
 */
export function ScrollTimeline({
  events,
  personById,
  context,
  viewKey,
}: {
  events: TimelineEvent[];
  personById: PersonIndex;
  context: DisplayContext;
  /** 絞り込みの名前。変わったら、はじめから読む。 */
  viewKey: string;
}) {
  const vertical = context.locale === 'ja';
  const compact = useCompact();
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ height: number; rem: number } | null>(null);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const height = element.clientHeight;
      setBox((old) => (old?.height === height && old.rem === rem ? old : { height, rem }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (!box) return null;
    const preface = Math.round((vertical ? 9 : 17) * box.rem);
    return layoutScroll(events, {
      vertical,
      band: box.height - FRAME * box.rem,
      rem: box.rem,
      preface,
      compact,
    });
  }, [events, vertical, box, compact]);
  const ruler = useMemo(() => (layout ? rulerOf(layout) : { parts: [], knots: [] }), [layout]);

  // 読んでいる年が変わっても、描き直すのは下の目盛りだけにする（巻物の本体は動かさない）。
  const report = useRef<(now: Reading) => void>(() => {});
  const oldRoll = useRef<HTMLSpanElement>(null);
  const newRoll = useRef<HTMLSpanElement>(null);
  const lens = useRef<HTMLSpanElement>(null);

  // 動いているあいだは、軸の太さと目盛りの窓だけを直接動かす（描き直しは年が変わったときだけ）。
  const sync = useCallback(() => {
    const element = scroller.current;
    if (!element || !layout) return;
    const at = Math.abs(element.scrollLeft);
    const max = Math.max(1, element.scrollWidth - element.clientWidth);
    const done = Math.min(1, at / max);
    for (const [roll, share] of [
      [oldRoll.current, done],
      [newRoll.current, 1 - done],
    ] as const) {
      roll?.style.setProperty('--roll', (0.42 + 0.58 * Math.sqrt(share)).toFixed(3));
      roll?.style.setProperty('--turn', `${(at * 0.35).toFixed(1)}px`);
    }
    const from = rulerAt(ruler.knots, at);
    anchor.current = from;
    const to = rulerAt(ruler.knots, at + element.clientWidth);
    if (lens.current) {
      lens.current.style.transform = `translateX(${(vertical ? -1 : 1) * from * 100}%) scaleX(${Math.max(0.012, to - from)})`;
    }
    const now = readingAt(layout, at + element.clientWidth * 0.3);
    if (now)
      report.current({ era: now.chapter.key, year: now.year.year, eraYear: now.year.eraYear });
  }, [layout, ruler, vertical]);
  const reel = useScrollReel(scroller, vertical ? -1 : 1, sync);

  // 絞り込みが変わったら、はじめから。同じ見方のまま大きさが変わったときは、読んでいた年を保つ。
  const placed = useRef<string | null>(null);
  const anchor = useRef(0);
  useLayoutEffect(() => {
    if (!layout) return;
    if (placed.current === viewKey) {
      reel.jumpTo(offsetAt(ruler.knots, anchor.current));
    } else {
      const first = placed.current === null;
      placed.current = viewKey;
      reel.jumpTo((first && takePlace(viewKey)) || 0);
    }
    sync();
  }, [layout, ruler, viewKey, reel, sync]);

  const remember = useCallback(() => {
    try {
      sessionStorage.setItem(PLACE_KEY, JSON.stringify({ viewKey, at: reel.position() }));
    } catch {
      // 覚えられなければ、次ははじめから。
    }
  }, [reel, viewKey]);

  const paper = useMemo(() => ({ '--sunago': sunago() }) as CSSProperties, []);

  return (
    <div className={cn('emaki', vertical ? 'emaki--tate' : 'emaki--yoko')} style={paper}>
      <div ref={stage} className="emaki__stage">
        <span ref={oldRoll} className="emaki__roll emaki__roll--old" aria-hidden />
        <span ref={newRoll} className="emaki__roll emaki__roll--new" aria-hidden />
        <section
          ref={scroller}
          className="emaki__window"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: 横に流れる領域は、キーボードでも進めるように焦点を受ける
          tabIndex={0}
          aria-label={m.timeline_title()}
          data-timeline-window
        >
          {layout && (
            <div className="emaki__paper">
              <p className="emaki__preface">{m.timeline_lead()}</p>
              <ol data-timeline="scroll" className="emaki__list">
                {layout.chapters.map((chapter) =>
                  chapter.years.map((block, index) => (
                    <YearSection
                      key={block.key}
                      chapter={chapter}
                      block={block}
                      opens={index === 0}
                      closes={index === chapter.years.length - 1}
                      rows={layout.rows}
                      letters={layout.letters}
                      rem={box?.rem ?? 16}
                      personById={personById}
                      context={context}
                      onLeave={remember}
                    />
                  )),
                )}
              </ol>
              <p className="emaki__end">{m.timeline_end()}</p>
            </div>
          )}
        </section>
      </div>
      {layout && (
        <Ruler
          parts={ruler.parts}
          knots={ruler.knots}
          report={report}
          reel={reel}
          lens={lens}
          scroller={scroller}
          chapters={layout.chapters}
          context={context}
        />
      )}
    </div>
  );
}

function takePlace(viewKey: string): number | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null');
    sessionStorage.removeItem(PLACE_KEY);
    return saved?.viewKey === viewKey ? Number(saved.at) : null;
  } catch {
    return null;
  }
}

/** 1年ぶん。章のはじめの年には、元号の扉が付く。 */
const YearSection = memo(function YearSection({
  chapter,
  block,
  opens,
  closes,
  rows,
  letters,
  rem,
  personById,
  context,
  onLeave,
}: {
  chapter: Chapter;
  block: YearBlock;
  opens: boolean;
  closes: boolean;
  rows: number;
  letters: number;
  rem: number;
  personById: PersonIndex;
  context: DisplayContext;
  onLeave: () => void;
}) {
  const vertical = context.locale === 'ja';
  const size =
    (opens ? chapter.opening : 0) + block.gap + block.size + (closes ? Math.round(3 * rem) : 0);
  const beads = Math.min(block.quiet, 14);
  return (
    <li
      data-year={block.year}
      data-era={chapter.key}
      className="emaki__year"
      style={{ '--size': `${size}px` } as CSSProperties}
    >
      {opens && (
        <div
          className="emaki__chapter"
          style={{ '--size': `${chapter.opening}px` } as CSSProperties}
          data-tour="timeline-era"
        >
          <Haze />
          <h2 className="emaki__era">{eraName(chapter.key, context.locale)}</h2>
          <p className="emaki__range">
            <span className="emaki__span year">
              {chapter.from}–{chapter.to}
            </span>
            <span className="emaki__dot">·</span>
            <span>
              <Tate>{m.timeline_count({ count: chapter.count })}</Tate>
            </span>
          </p>
        </div>
      )}
      <div className="emaki__gap" style={{ '--size': `${block.gap}px` } as CSSProperties}>
        {!opens &&
          Array.from({ length: beads }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 数だけの飾り
            <i key={index} aria-hidden />
          ))}
      </div>
      <div className="emaki__body" style={{ '--size': `${block.size}px` } as CSSProperties}>
        <h3 className="emaki__when">
          <span className="emaki__ad year">{block.year}</span>
          {vertical && block.eraYear !== null && (
            <span className="emaki__wareki">
              {eraName(chapter.key, 'ja')}
              <Tate>{`${block.eraYear === 1 ? '元' : block.eraYear}年`}</Tate>
            </span>
          )}
        </h3>
        {block.columns.map((column) => (
          <div
            key={column[0]!.id}
            className="emaki__column"
            data-alone={column.length === 1 && rows > 1 ? block.year % 4 : undefined}
            style={
              vertical ? { gridTemplateColumns: `repeat(${rows}, minmax(0, 1fr))` } : undefined
            }
          >
            {column.map((event) => (
              <EventStrip
                key={event.id}
                event={event}
                personById={personById}
                context={context}
                letters={letters}
                onLeave={onLeave}
              />
            ))}
          </div>
        ))}
      </div>
    </li>
  );
});

/** 章の扉にたなびく、絵巻のすやり霞。 */
function Haze() {
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="none" className="emaki__haze" aria-hidden>
      <path d="M-20 88H262a13 11 0 0 1 0 22H168a9 7 0 0 0 0 14H338a13 11 0 0 1 0 22H214a9 7 0 0 0 0 14H290a13 11 0 0 1 0 22H-20Z" />
      <path d="M420 408H176a13 11 0 0 0 0 22H250a9 7 0 0 1 0 14H72a13 11 0 0 0 0 22H196a9 7 0 0 1 0 14H128a13 11 0 0 0 0 22H420Z" />
    </svg>
  );
}

/**
 * 下の目盛り。一族の時間を端から端まで1本で見せ、いま見えているところに窓を置く。
 * 押す・つかんで動かす・矢印キーのどれでも、その年へ飛べる。
 */
function Ruler({
  parts,
  knots,
  report,
  reel,
  lens,
  scroller,
  chapters,
  context,
}: {
  parts: RulerPart[];
  knots: Knot[];
  /** 読んでいる年を受け取る口。 */
  report: RefObject<(now: Reading) => void>;
  reel: Reel;
  lens: RefObject<HTMLSpanElement | null>;
  scroller: RefObject<HTMLElement | null>;
  chapters: Chapter[];
  context: DisplayContext;
}) {
  const vertical = context.locale === 'ja';
  const track = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  report.current = (now) =>
    setReading((old) => (old?.year === now.year && old.era === now.era ? old : now));
  const years = useMemo(() => parts.flatMap((part) => part.bars), [parts]);

  const place = (event: PointerEvent, smooth: boolean) => {
    const area = track.current?.getBoundingClientRect();
    if (!area) return;
    const share = (event.clientX - area.left) / area.width;
    const at = Math.min(1, Math.max(0, vertical ? 1 - share : share));
    const target = offsetAt(knots, at) - (scroller.current?.clientWidth ?? 0) * 0.3;
    if (smooth) reel.glideTo(target);
    else reel.jumpTo(target);
  };
  const openChapter = (chapter: Chapter) => reel.glideTo(chapter.offset - 24);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = {
      ArrowLeft: vertical ? 1 : -1,
      ArrowRight: vertical ? -1 : 1,
      ArrowUp: 1,
      ArrowDown: -1,
    }[event.key];
    const last = years.length - 1;
    const now = years.findIndex((bar) => bar.year === reading?.year);
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? last : step ? Math.max(0, now) + step : null;
    if (next === null) return;
    event.preventDefault();
    const bar = years[Math.min(last, Math.max(0, next))];
    if (bar) reel.glideTo(offsetAt(knots, bar.at) - (scroller.current?.clientWidth ?? 0) * 0.28);
  };

  const eraLabel = reading ? eraName(reading.era, context.locale) : '';
  const wareki =
    vertical && reading?.eraYear
      ? `${eraLabel}${reading.eraYear === 1 ? '元' : reading.eraYear}年`
      : eraLabel;
  // 日本語は右が古いので、並びも右から。
  const older = { label: m.timeline_to_start(), run: () => reel.glideTo(0) };
  const newer = { label: m.timeline_to_now(), run: () => reel.glideTo(Number.MAX_SAFE_INTEGER) };
  const [left, right] = vertical ? [newer, older] : [older, newer];

  return (
    <nav aria-label={m.timeline_ruler()} className="emaki__ruler">
      <Hint label={left.label} side="top">
        <button type="button" onClick={left.run} aria-label={left.label} className="emaki__edge">
          <ChevronFirst aria-hidden />
        </button>
      </Hint>
      <div className="emaki__scale" dir={vertical ? 'rtl' : 'ltr'}>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label={m.timeline_ruler()}
          aria-valuemin={years[0]?.year ?? 0}
          aria-valuemax={years.at(-1)?.year ?? 0}
          aria-valuenow={reading?.year ?? years[0]?.year ?? 0}
          aria-valuetext={`${reading?.year ?? ''} ${wareki}`}
          className="emaki__track"
          onKeyDown={onKeyDown}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            place(event, true);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId) && event.buttons)
              place(event, false);
          }}
        >
          <Bars years={years} />
          <span ref={lens} className="emaki__lens" aria-hidden />
        </div>
        <div className="emaki__eras">
          {parts.map((part, index) => (
            <button
              key={part.key}
              type="button"
              data-era={part.key}
              aria-current={reading?.era === part.key ? 'true' : undefined}
              onClick={() => openChapter(chapters[index]!)}
              style={{ inlineSize: `${part.span * 100}%` }}
            >
              <span dir="ltr">{eraName(part.key, context.locale)}</span>
            </button>
          ))}
        </div>
      </div>
      <Hint label={right.label} side="top">
        <button type="button" onClick={right.run} aria-label={right.label} className="emaki__edge">
          <ChevronLast aria-hidden />
        </button>
      </Hint>
      <p className="emaki__now" aria-hidden>
        <b className="year">{reading?.year}</b>
        <span>{wareki}</span>
      </p>
    </nav>
  );
}

/** 出来事の多さの棒。年が動くたびに描き直さないよう、分けておく。 */
const Bars = memo(function Bars({ years }: { years: RulerPart['bars'] }) {
  const most = Math.max(1, ...years.map((bar) => bar.count));
  return years.map((bar, index) => (
    <span
      // biome-ignore lint/suspicious/noArrayIndexKey: 改元の年は同じ年が2つ並ぶ
      key={`${bar.year}-${index}`}
      className="emaki__bar"
      style={{
        insetInlineStart: `${bar.at * 100}%`,
        blockSize: `${18 + 82 * Math.sqrt(bar.count / most)}%`,
      }}
      aria-hidden
    />
  ));
});
