import type { AmbiguousDate } from '@family-tree/shared/pure';
import { toWareki } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
import { Pause, Play } from 'lucide-react';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { TimelineEvent } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import { useReducedMotion } from '@/lib/media';
import * as m from '@/paraglide/messages.js';
import { detailOf, type Era, kindColor, kindLabel, type PersonIndex, peopleOf } from './model';

/** 1つの年（出来事のある年）ぶんの奥行き（px）。 */
const SPACING = 560;
/** どこまで先を描くか（年の数）。 */
const AHEAD = 8;
const GOLDEN_ANGLE = 2.399963;

interface Placed {
  event: TimelineEvent;
  x: number;
  y: number;
  /** 奥行き（絶対位置）。 */
  z: number;
}

/**
 * 時の回廊。奥へ進むほど未来へ、手前へ戻るほど過去へ。
 * 出来事のある年を1つずつくぐっていき、その年の出来事はらせん状に浮かぶ。
 * 10年が変わると輪を、元号が変わると光る門をくぐる。
 * CSSの3D変形だけで描くので、特別な部品は読み込まない。
 */
export function TimeCorridor({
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
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const camera = useRef({ position: -0.6, target: -0.6 });
  const [step, setStep] = useState(-0.5);
  const [playing, setPlaying] = useState(false);
  const [size, setSize] = useState({ width: 1000, height: 600 });

  const radiusX = Math.min(size.width * 0.34, 440);
  const radiusY = Math.min(size.height * 0.28, 210);

  // 出来事のある年だけを並べる（空白の年は飛ばして、いつも何かが見えるようにする）。
  const slots = useMemo(() => {
    const byYear = new Map<number, TimelineEvent[]>();
    for (const event of events) {
      const list = byYear.get(event.date.year);
      if (list) list.push(event);
      else byYear.set(event.date.year, [event]);
    }
    return [...byYear.entries()].sort((a, b) => a[0] - b[0]);
  }, [events]);
  const last = Math.max(0, slots.length - 1);

  const placed = useMemo<Placed[]>(() => {
    const out: Placed[] = [];
    slots.forEach(([year, list], slot) => {
      list.forEach((event, index) => {
        // 同じ年の出来事は、少しずつ奥へずらしながら輪の上に散らす（らせん）。
        const angle = year * 0.9 + index * GOLDEN_ANGLE;
        out.push({
          event,
          x: Math.cos(angle) * radiusX,
          y: Math.sin(angle) * radiusY,
          z: slot * SPACING + 240 + (index / Math.max(1, list.length)) * SPACING * 0.7,
        });
      });
    });
    return out;
  }, [slots, radiusX, radiusY]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // カメラを目標へなめらかに寄せる。描き直しは0.25年ごとだけにして、毎コマはCSS変数を書き換える。
  useEffect(() => {
    let frame = 0;
    let previous = performance.now();
    const tick = (time: number) => {
      const delta = Math.min(0.1, (time - previous) / 1000);
      previous = time;
      const cam = camera.current;
      if (playing) cam.target = Math.min(last + 0.4, cam.target + delta * 1.1);
      if (playing && cam.target >= last + 0.4) setPlaying(false);
      cam.position = reduced ? cam.target : cam.position + (cam.target - cam.position) * 0.12;
      stage.current?.style.setProperty('--cam', String(cam.position * SPACING));
      const next = Math.round(cam.position * 4) / 4;
      setStep((current) => (current === next ? current : next));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, reduced, last]);

  const move = useCallback(
    (amount: number) => {
      const cam = camera.current;
      cam.target = Math.min(last + 0.4, Math.max(-0.6, cam.target + amount));
    },
    [last],
  );

  // 最初の位置は描く前に入れておく（CSS変数はReactに持たせず、毎コマ直接書き換える）。
  useLayoutEffect(() => {
    stage.current?.style.setProperty('--cam', String(camera.current.position * SPACING));
  }, []);

  // ホイール・ドラッグ・キーで進む。少しでも引きずったら、そのあとのクリックは無視する。
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setPlaying(false);
      move((event.deltaY + event.deltaX) * 0.004);
    };
    let dragging: { y: number; x: number } | null = null;
    let travelled = 0;
    const onDown = (event: PointerEvent) => {
      dragging = { x: event.clientX, y: event.clientY };
      travelled = 0;
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dy = event.clientY - dragging.y;
      const dx = event.clientX - dragging.x;
      dragging = { x: event.clientX, y: event.clientY };
      travelled += Math.abs(dx) + Math.abs(dy);
      if (travelled < 6) return;
      setPlaying(false);
      move(-(dy + dx * 0.5) * 0.012);
    };
    const onUp = () => {
      dragging = null;
    };
    const onClick = (event: MouseEvent) => {
      if (travelled >= 6) {
        event.preventDefault();
        event.stopPropagation();
        travelled = 0;
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('click', onClick, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('click', onClick, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [move]);

  const camZ = step * SPACING;
  const visible = placed.filter((item) => {
    const depth = item.z - camZ;
    return depth > -40 && depth < AHEAD * SPACING;
  });
  const currentSlot = Math.min(last, Math.max(0, Math.floor(step + 0.45)));
  const currentYear = slots[currentSlot]?.[0] ?? new Date().getFullYear();
  const wareki =
    context.locale === 'ja'
      ? toWareki({ year: currentYear, month: 7, day: 1, qualifier: 'exact', calendar: 'gregorian' })
      : null;
  const eraOf = (year: number) =>
    eras.find((candidate) => year >= candidate.start && year < candidate.end);
  const era = eraOf(currentYear);

  const marks: { slot: number; year: number; decade: boolean; gate: Era | null }[] = [];
  for (
    let slot = Math.max(0, Math.floor(step));
    slot <= Math.min(last, Math.floor(step) + AHEAD);
    slot++
  ) {
    const year = slots[slot]![0];
    const previous = slots[slot - 1]?.[0];
    const gate =
      previous !== undefined && eraOf(previous)?.key !== eraOf(year)?.key
        ? (eraOf(year) ?? null)
        : null;
    marks.push({
      slot,
      year,
      decade: previous === undefined || Math.floor(previous / 10) !== Math.floor(year / 10),
      gate,
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={stage}
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: キーボードで時を進めるため、焦点を受け取る
        tabIndex={0}
        aria-label={m.corridor_label()}
        aria-roledescription={m.corridor_role()}
        data-timeline="corridor"
        onKeyDown={(event) => {
          const keys: Record<string, number> = {
            ArrowUp: 1,
            ArrowRight: 1,
            ArrowDown: -1,
            ArrowLeft: -1,
            PageUp: 10,
            PageDown: -10,
          };
          if (event.key in keys) {
            event.preventDefault();
            setPlaying(false);
            move(keys[event.key]!);
          }
        }}
        className="relative h-[min(72dvh,46rem)] cursor-grab touch-none select-none overflow-hidden rounded-card bg-[#0b0d11] text-white shadow-panel outline-none active:cursor-grabbing"
        style={{ perspective: '900px', perspectiveOrigin: '50% 42%' }}
      >
        {/* 星と霧 */}
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            backgroundImage:
              'radial-gradient(1px 1px at 12% 22%, #fff8, transparent), radial-gradient(1px 1px at 72% 18%, #fff6, transparent), radial-gradient(1.5px 1.5px at 38% 72%, #fff5, transparent), radial-gradient(1px 1px at 88% 64%, #fff7, transparent), radial-gradient(1px 1px at 56% 40%, #fff4, transparent), radial-gradient(1px 1px at 22% 86%, #fff6, transparent), radial-gradient(1px 1px at 8% 60%, #fff5, transparent), radial-gradient(1px 1px at 93% 30%, #fff5, transparent), radial-gradient(ellipse at 50% 42%, color-mix(in oklab, var(--color-accent) 26%, transparent), transparent 62%)',
          }}
          aria-hidden
        />

        {/* 床の格子。カメラと一緒に流れて、前へ進んでいる感じを出す。 */}
        <div
          className="pointer-events-none absolute left-1/2 top-[42%]"
          style={{
            width: 5000,
            height: 12000,
            marginLeft: -2500,
            marginTop: -6000,
            transform: `translateY(${radiusY * 1.6}px) rotateX(90deg)`,
            backgroundImage:
              'linear-gradient(to right, rgb(255 255 255 / 0.1) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.1) 1px, transparent 1px)',
            backgroundSize: `180px ${SPACING / 2}px`,
            backgroundPositionY: 'calc(var(--cam) * 1px)',
            maskImage: 'radial-gradient(ellipse at 50% 50%, black 10%, transparent 55%)',
          }}
          aria-hidden
        />

        <div
          className="pointer-events-none absolute left-1/2 top-[42%]"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* 年の数字と、10年ごとの輪、元号の門 */}
          {marks.map(({ slot, year, decade, gate }) => (
            <div
              key={slot}
              className="absolute left-0 top-0"
              style={depthStyle(0, 0, slot * SPACING + 80)}
            >
              {(decade || gate) && (
                <span
                  className="absolute rounded-[50%]"
                  style={{
                    width: radiusX * 2.5,
                    height: radiusY * 2.7,
                    left: -radiusX * 1.25,
                    top: -radiusY * 1.35,
                    border: gate
                      ? '2px solid color-mix(in oklab, var(--color-accent) 70%, white)'
                      : '1px solid rgb(255 255 255 / 0.18)',
                    boxShadow: gate
                      ? '0 0 80px color-mix(in oklab, var(--color-accent) 55%, transparent), inset 0 0 60px color-mix(in oklab, var(--color-accent) 35%, transparent)'
                      : undefined,
                  }}
                />
              )}
              <span
                className="year serif absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap leading-none"
                style={{
                  fontSize: decade ? 150 : 96,
                  color: decade ? 'rgb(255 255 255 / 0.22)' : 'rgb(255 255 255 / 0.1)',
                }}
              >
                {year}
              </span>
              {gate && (
                <span
                  className="serif absolute -translate-x-1/2 whitespace-nowrap text-6xl"
                  style={{
                    top: -radiusY * 1.35 - 84,
                    color: 'color-mix(in oklab, var(--color-accent) 60%, white)',
                    textShadow:
                      '0 0 30px color-mix(in oklab, var(--color-accent) 60%, transparent)',
                  }}
                >
                  {gate.label}
                </span>
              )}
            </div>
          ))}

          {/* 出来事 */}
          {visible.map((item) => (
            <CorridorCard
              key={item.event.id}
              item={item}
              personById={personById}
              context={context}
              clickable={item.z - camZ > 160}
            />
          ))}
        </div>

        {/* 今どこにいるか */}
        <div className="pointer-events-none absolute left-4 top-4 md:left-6 md:top-5">
          <p className="year serif text-5xl leading-none tracking-tight md:text-6xl">
            {currentYear}
          </p>
          <p className="mt-1.5 text-sm text-white/65">
            {wareki
              ? `${wareki.era.name}${wareki.year === 1 ? '元' : wareki.year}年`
              : (era?.label ?? '')}
          </p>
        </div>
        <p className="pointer-events-none absolute right-4 top-5 hidden max-w-[16rem] text-right text-xs leading-relaxed text-white/50 sm:block">
          {m.corridor_hint()}
        </p>

        <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-[16px] border border-white/10 bg-white/[0.06] p-2 backdrop-blur-md md:inset-x-6 md:bottom-5">
          <button
            type="button"
            disabled={reduced}
            onClick={() => {
              if (!playing && camera.current.target >= last) camera.current.target = -0.6;
              setPlaying((value) => !value);
            }}
            aria-label={playing ? m.timeline_pause() : m.timeline_play()}
            className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-white text-[#0b0d11] transition-transform hover:scale-105 disabled:opacity-40"
          >
            {playing ? (
              <Pause className="size-4" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
          </button>
          <input
            type="range"
            aria-label={m.lifelines_year()}
            aria-valuetext={String(currentYear)}
            min={0}
            max={last}
            step={1}
            value={currentSlot}
            onChange={(event) => {
              setPlaying(false);
              camera.current.target = Number(event.target.value) - 0.45;
            }}
            className="min-w-0 flex-1 accent-white"
          />
          <span className="year hidden w-24 text-right text-xs text-white/60 sm:block">
            {m.timeline_count({ count: slots[currentSlot]?.[1].length ?? 0 })}
          </span>
        </div>
      </div>
    </div>
  );
}

/** 奥行き z の位置に置く。見る人との距離に応じて、遠くは霧に溶け、近くは消える。 */
function depthStyle(x: number, y: number, z: number): CSSProperties {
  return {
    '--z': z,
    '--d': 'calc(var(--z) - var(--cam))',
    transform: `translate3d(${x}px, ${y}px, calc(var(--d) * -1px))`,
    opacity: `clamp(0, min(calc((var(--d) - 30) / 200), calc((${AHEAD * SPACING} - var(--d)) / ${
      AHEAD * SPACING * 0.45
    })), 1)`,
  } as CSSProperties;
}

function CorridorCard({
  item,
  personById,
  context,
  clickable,
}: {
  item: Placed;
  personById: PersonIndex;
  context: DisplayContext;
  clickable: boolean;
}) {
  const { event } = item;
  const people = peopleOf(event, personById);
  const detail = detailOf(event);
  const person = people[0];
  return (
    <div className="absolute left-0 top-0" style={depthStyle(item.x, item.y, item.z)}>
      <Link
        to="/"
        search={{ person: person?.id }}
        tabIndex={clickable ? 0 : -1}
        className="block w-[224px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[18px] border border-white/15 bg-white/[0.08] p-3 text-white shadow-[0_20px_60px_-20px_rgb(0_0_0/0.8)] backdrop-blur-md transition-colors hover:bg-white/[0.14]"
        style={{ pointerEvents: clickable ? 'auto' : 'none' }}
      >
        <span
          className="absolute inset-x-0 top-0 h-[3px]"
          style={{ background: kindColor[event.kind] }}
        />
        <p className="flex items-center gap-1.5 text-[0.6875rem] text-white/60">
          <span style={{ color: `color-mix(in oklab, ${kindColor[event.kind]} 70%, white)` }}>
            {kindLabel[event.kind]()}
          </span>
          <span aria-hidden>·</span>
          <span className="year">{formatDate(event.date as AmbiguousDate, context)}</span>
        </p>
        <div className="mt-2 flex flex-col gap-1.5">
          {people.map((candidate) => (
            <span key={candidate.id} className="flex min-w-0 items-center gap-2">
              <PersonAvatar
                person={candidate}
                locale={context.locale}
                size={28}
                className="ring-1 ring-white/30"
              />
              <span className="serif truncate text-[0.95rem]">
                {nameOf(candidate, context) || m.unnamed()}
              </span>
            </span>
          ))}
        </div>
        {detail && <p className="mt-1.5 truncate text-xs text-white/55">{detail}</p>}
      </Link>
    </div>
  );
}
