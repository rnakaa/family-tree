import type { TreePerson } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ChevronDown,
  Globe2,
  List,
  LocateFixed,
  Map as MapIcon,
  Mountain,
  Pause,
  Play,
  Route,
  Waypoints,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LedText } from '@/components/lights/LedText';
import {
  FamilyMap,
  type FamilyMapApi,
  type MapLayers,
  type MapMode,
} from '@/components/map/FamilyMap';
import { buildGeography, type VisiblePlace } from '@/components/map/model';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Button } from '@/components/ui/button';
import { FilterChip, Hint, SegmentedControl, Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { type DisplayContext, lifeSpan, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { useLook } from '@/lib/look';
import { useCompact, useReducedMotion } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const MODE_KEY = 'family-tree.map-mode';

function savedMode(): MapMode {
  try {
    const value = localStorage.getItem(MODE_KEY);
    if (value === 'globe' || value === 'flat' || value === 'relief') return value;
  } catch {
    // 読めなくても地球儀で開く。
  }
  return 'globe';
}

/**
 * 一族の地図（要件 6章「地図表示」、12章「一族の移動の歴史が見える」）。
 * 出身地と墓地だけをピンで出し、親から子への移り住みと、ひとりの一生の移動を弧で結ぶ。
 * 地球儀・平面・立体の3つの見え方と、年を動かして一族が広がっていく様子を見る仕掛けがある。
 */
export function MapPage() {
  const [settings, setDisplay] = useDisplaySettings();
  const context: DisplayContext = {
    locale: getLocale() as DisplayContext['locale'],
    calendar: settings.calendar,
  };
  const compact = useCompact();
  const reduced = useReducedMotion();
  const look = useLook();
  const mapApi = useRef<FamilyMapApi>(null);
  const [mode, setModeState] = useState<MapMode>(savedMode);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [layers, setLayers] = useState<MapLayers>({
    birth: true,
    grave: true,
    living: true,
    life: false,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  // スマホでは地図を広く見せたいので、説明と切り替えはたたんでおく。
  const [panelOpen, setPanelOpen] = useState(
    () => !window.matchMedia('(max-width: 767px)').matches,
  );
  const now = new Date().getFullYear();
  const [year, setYear] = useState(now);
  const [playing, setPlaying] = useState(false);

  const placeMap = useQuery({ queryKey: ['place-map'], queryFn: api.placeMap, staleTime: 60_000 });
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  const personById = useMemo(
    () => new Map((tree.data?.persons ?? []).map((person) => [person.id, person])),
    [tree.data],
  );

  const geography = useMemo(
    () => buildGeography(placeMap.data?.places ?? [], tree.data, year),
    [placeMap.data, tree.data, year],
  );
  const [firstYear] = geography.yearRange;

  const setMode = (next: MapMode) => {
    setModeState(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // 保存できなくても切り替えはできる。
    }
  };

  // 年を流す。一族が土地に広がっていく様子を、16秒ほどで見せる。
  useEffect(() => {
    if (!playing) return;
    const span = Math.max(1, now - firstYear);
    const timer = window.setInterval(() => {
      setYear((current) => {
        const next = current + Math.max(1, Math.round(span / 80));
        if (next >= now) {
          setPlaying(false);
          return now;
        }
        return next;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [playing, firstYear, now]);

  const selected = geography.places.find(({ place }) => place.id === selectedId) ?? null;
  const counts = useMemo(() => {
    let births = 0;
    let graves = 0;
    for (const entry of geography.places) {
      if (entry.births.length > 0) births += 1;
      if (entry.graves.length > 0) graves += 1;
    }
    return { births, graves };
  }, [geography]);

  const loading = placeMap.isLoading || tree.isLoading;
  const empty = !loading && (placeMap.data?.places.length ?? 0) === 0;

  const select = (placeId: string | null) => {
    setSelectedId(placeId);
    if (placeId) setListOpen(false);
  };

  const modeOptions = [
    { value: 'globe' as const, label: m.map_mode_globe(), icon: <Globe2 /> },
    { value: 'flat' as const, label: m.map_mode_flat(), icon: <MapIcon /> },
    { value: 'relief' as const, label: m.map_mode_relief(), icon: <Mountain /> },
  ];

  return (
    <div
      className="relative h-dvh w-full overflow-hidden"
      style={{
        background:
          look === 'lights'
            ? '#030304'
            : 'radial-gradient(ellipse at 50% 45%, color-mix(in oklab, var(--color-surface) 70%, var(--color-sunken)), var(--color-sunken) 70%)',
      }}
    >
      <FamilyMap
        ref={mapApi}
        mode={mode}
        geography={geography}
        layers={layers}
        selectedId={selectedId}
        onSelect={select}
        onStatus={setStatus}
        spin={!selectedId && !playing}
        look={look}
      />

      {(loading || status === 'loading') && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Spinner />
        </div>
      )}

      {/* 左上：見出し・見え方・重ねるもの */}
      <div className="pointer-events-none absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex max-h-[calc(100dvh-12rem)] flex-col gap-2 md:right-auto md:top-[5.25rem] md:max-h-[calc(100dvh-7rem)] md:w-[23rem]">
        <section
          className="glass pointer-events-auto animate-rise-in rounded-[22px] p-4"
          data-tour="map-panel"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">{m.map_eyebrow()}</p>
              <h1 className="serif mt-1 text-2xl leading-tight text-ink">
                <LedText>{m.map_title()}</LedText>
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen((value) => !value)}
              aria-expanded={panelOpen}
              aria-label={panelOpen ? m.question_collapse() : m.map_show_controls()}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
            >
              <ChevronDown
                className={cn('size-4 transition-transform', panelOpen && 'rotate-180')}
                aria-hidden
              />
            </button>
          </div>

          {/* スマホで操作をたたんでいるあいだも、2色の灯りの意味がわかるようにする。 */}
          {!panelOpen && look === 'lights' && (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {[
                { tone: 'var(--color-kind-birth)', label: m.map_kind_birth() },
                { tone: 'var(--color-kind-grave)', label: m.map_kind_grave() },
              ].map(({ tone, label }) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span
                    className="size-2 rounded-full"
                    style={{ background: tone, boxShadow: `0 0 8px ${tone}` }}
                    aria-hidden
                  />
                  {label}
                </span>
              ))}
            </p>
          )}

          {panelOpen && (
            <div className="mt-3 flex flex-col gap-3">
              <div className="grid grid-cols-3 gap-2">
                <Stat
                  label={m.map_kind_birth()}
                  value={m.map_places_count({ count: counts.births })}
                  tone="var(--color-accent)"
                />
                <Stat
                  label={m.map_kind_grave()}
                  value={m.map_places_count({ count: counts.graves })}
                  tone="var(--color-kind-grave)"
                />
                <Stat
                  label={m.map_farthest()}
                  value={
                    geography.farthestLivingKm > 0
                      ? `${geography.farthestLivingKm.toLocaleString()} km`
                      : '—'
                  }
                />
              </div>

              <SegmentedControl
                label={m.map_mode()}
                value={mode}
                onChange={setMode}
                options={modeOptions}
                className="w-full [&>label]:flex-1"
              />

              <div className="flex flex-wrap gap-1.5">
                <FilterChip
                  active={layers.birth}
                  onClick={() => setLayers((value) => ({ ...value, birth: !value.birth }))}
                  color="var(--color-accent)"
                >
                  {m.map_kind_birth()}
                </FilterChip>
                <FilterChip
                  active={layers.grave}
                  onClick={() => setLayers((value) => ({ ...value, grave: !value.grave }))}
                  color="var(--color-kind-grave)"
                >
                  {m.map_kind_grave()}
                </FilterChip>
                <FilterChip
                  active={layers.living}
                  onClick={() => setLayers((value) => ({ ...value, living: !value.living }))}
                >
                  <Waypoints className="size-3.5" aria-hidden />
                  {m.map_layer_living()}
                </FilterChip>
                <FilterChip
                  active={layers.life}
                  onClick={() => setLayers((value) => ({ ...value, life: !value.life }))}
                >
                  <Route className="size-3.5" aria-hidden />
                  {m.map_layer_life()}
                </FilterChip>
              </div>
              <p className="text-xs leading-relaxed text-muted">
                {mode === 'globe'
                  ? m.map_lead_globe()
                  : mode === 'relief'
                    ? m.map_lead_relief()
                    : look === 'lights'
                      ? m.map_lead_lights()
                      : m.map_lead()}
              </p>
              {look === 'lights' && (
                <ReplayButton
                  reduced={reduced}
                  onPlay={() => {
                    setDisplay({ motion: reduced ? 'full' : settings.motion });
                    setSelectedId(null);
                    setMode('globe');
                    mapApi.current?.replay();
                  }}
                />
              )}
              {layers.living && year < now && (
                <p className="text-xs leading-relaxed text-muted">{m.map_living_now_only()}</p>
              )}
            </div>
          )}
        </section>

        {!compact && panelOpen && !empty && (
          <PlaceList
            places={geography.places}
            open={listOpen}
            onToggle={() => setListOpen((value) => !value)}
            selectedId={selectedId}
            onPick={(placeId) => {
              select(placeId);
              mapApi.current?.flyToPlace(placeId);
            }}
          />
        )}

        {empty && (
          <div className="glass pointer-events-auto rounded-[18px] p-4 text-sm leading-relaxed text-muted">
            {m.map_empty()}
          </div>
        )}
        {status === 'failed' && (
          <div className="glass pointer-events-auto rounded-[18px] p-4 text-sm leading-relaxed text-muted">
            {m.map_unavailable()}
          </div>
        )}
      </div>

      {/* 下：年の流れ */}
      {!empty && (
        <div className="glass pointer-events-auto absolute bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-3 right-3 z-10 flex items-center gap-3 rounded-[20px] p-2 pr-3 md:bottom-5 md:left-1/2 md:right-auto md:w-[min(34rem,calc(100vw-30rem))] md:-translate-x-1/2">
          <Hint label={playing ? m.timeline_pause() : m.map_play()}>
            <button
              type="button"
              disabled={reduced}
              onClick={() => {
                if (!playing && year >= now) setYear(firstYear);
                setSelectedId(null);
                setPlaying((value) => !value);
              }}
              aria-label={playing ? m.timeline_pause() : m.map_play()}
              className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-ink text-paper transition-transform hover:scale-105 disabled:opacity-40"
            >
              {playing ? (
                <Pause className="size-4" aria-hidden />
              ) : (
                <Play className="size-4" aria-hidden />
              )}
            </button>
          </Hint>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate text-xs text-muted">
                {year >= now ? m.map_year_all() : m.map_year_until({ year })}
              </p>
              <p className="year serif text-lg leading-none text-ink">{year}</p>
            </div>
            <input
              type="range"
              aria-label={m.map_year()}
              min={firstYear}
              max={now}
              step={1}
              value={year}
              onChange={(event) => {
                setPlaying(false);
                setYear(Number(event.target.value));
              }}
              className="mt-1 w-full accent-[var(--color-accent)]"
            />
          </div>
          <Hint label={m.map_reset_view()}>
            <button
              type="button"
              onClick={() => mapApi.current?.reset()}
              aria-label={m.map_reset_view()}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
            >
              <LocateFixed className="size-4" aria-hidden />
            </button>
          </Hint>
          {compact && (
            <button
              type="button"
              onClick={() => setListOpen((value) => !value)}
              aria-label={m.map_list()}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
            >
              <List className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}

      {/* スマホ：場所の一覧は下から */}
      {compact && listOpen && !selected && (
        <div className="absolute inset-x-2 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-20 max-h-[50dvh] overflow-hidden">
          <PlaceList
            places={geography.places}
            open
            onToggle={() => setListOpen(false)}
            selectedId={selectedId}
            onPick={(placeId) => {
              select(placeId);
              mapApi.current?.flyToPlace(placeId);
            }}
          />
        </div>
      )}

      {selected && (
        <PlaceCard
          entry={selected}
          personById={personById}
          context={context}
          compact={compact}
          onClose={() => setSelectedId(null)}
          onFly={() => mapApi.current?.flyToPlace(selected.place.id)}
        />
      )}
    </div>
  );
}

/** 灯りがともっていく演出を、はじめから見るボタン。動きを減らす設定の端末では、その理由も書く。 */
function ReplayButton({ reduced, onPlay }: { reduced: boolean; onPlay: () => void }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      {reduced && <p className="text-xs leading-relaxed text-muted">{m.motion_off_note()}</p>}
      <Button size="sm" variant="outline" onClick={onPlay}>
        <Play aria-hidden />
        {reduced ? m.motion_play() : m.map_replay()}
      </Button>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-[14px] border border-hairline bg-surface/70 px-2.5 py-2 dark:border-line">
      <p className="flex items-center gap-1 truncate text-[0.6875rem] text-muted">
        {tone && (
          <span
            className="size-1.5 shrink-0 rounded-full"
            style={{ background: tone }}
            aria-hidden
          />
        )}
        {label}
      </p>
      <p className="year mt-0.5 truncate text-sm font-medium text-ink">{value}</p>
    </div>
  );
}

function pie(entry: VisiblePlace): string {
  const total = entry.births.length + entry.graves.length;
  const share = total ? Math.round((entry.births.length / total) * 100) : 100;
  return `conic-gradient(var(--color-accent) 0 ${share}%, var(--color-kind-grave) ${share}% 100%)`;
}

/** 場所の一覧。地図を見なくても、人の多い土地から順にたどれる（読み上げでも使える）。 */
function PlaceList({
  places,
  open,
  onToggle,
  selectedId,
  onPick,
}: {
  places: VisiblePlace[];
  open: boolean;
  onToggle: () => void;
  selectedId: string | null;
  onPick: (placeId: string) => void;
}) {
  const sorted = [...places].sort(
    (a, b) => b.births.length + b.graves.length - (a.births.length + a.graves.length),
  );
  return (
    <section className="glass pointer-events-auto flex min-h-0 flex-col overflow-hidden rounded-[22px]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-ink"
      >
        <span className="flex items-center gap-2">
          <List className="size-4 text-muted" aria-hidden />
          {m.map_list()}
          <span className="year text-xs text-subtle">{places.length}</span>
        </span>
        <ChevronDown
          className={cn('size-4 text-muted transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <ul className="scroll-quiet min-h-0 overflow-y-auto border-t border-line px-2 py-1.5">
          {sorted.map((entry) => (
            <li key={entry.place.id}>
              <button
                type="button"
                onClick={() => onPick(entry.place.id)}
                aria-current={selectedId === entry.place.id ? 'true' : undefined}
                className={cn(
                  'tap flex w-full items-center gap-3 rounded-[12px] px-2 text-left transition-colors hover:bg-sunken/70',
                  selectedId === entry.place.id && 'bg-accent-soft',
                )}
              >
                <span
                  className="size-4 shrink-0 rounded-full"
                  style={{ background: pie(entry) }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{entry.place.name}</span>
                <span className="year shrink-0 text-xs text-muted">
                  {m.map_people_count({ count: entry.births.length + entry.graves.length })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 選んだ場所。そこで生まれた人、そこに眠る人を顔で並べる。 */
function PlaceCard({
  entry,
  personById,
  context,
  compact,
  onClose,
  onFly,
}: {
  entry: VisiblePlace;
  personById: Map<string, TreePerson>;
  context: DisplayContext;
  compact: boolean;
  onClose: () => void;
  onFly: () => void;
}) {
  const { place, births, graves } = entry;
  const graveDetail = new Map<string, string | null | undefined>();
  for (const marker of place.markers)
    if (marker.kind === 'grave')
      for (const id of marker.personIds) graveDetail.set(id, marker.detail);

  const group = (title: string, ids: string[], tone: string, extra?: (id: string) => ReactNode) =>
    ids.length === 0 ? null : (
      <section>
        <h3 className="mb-1.5 flex items-center gap-2 px-2 text-xs font-medium text-muted">
          <span className="size-2 rounded-full" style={{ background: tone }} aria-hidden />
          {title}
          <span className="year text-subtle">{ids.length}</span>
        </h3>
        <ul className="flex flex-col">
          {ids.map((id) => {
            const person = personById.get(id);
            return (
              <li key={id}>
                <Link
                  to="/"
                  search={{ person: id }}
                  className="tap flex items-center gap-3 rounded-[12px] px-2 transition-colors hover:bg-sunken/70"
                >
                  {person ? (
                    <PersonAvatar person={person} locale={context.locale} size={32} />
                  ) : (
                    <span className="size-8 rounded-full bg-sunken" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="serif block truncate text-[0.95rem] text-ink">
                      {person ? nameOf(person, context) || m.unnamed() : m.unnamed()}
                    </span>
                    <span className="year block truncate text-xs text-subtle">
                      {[
                        person ? lifeSpan(person.birthYear, person.deathYear, person.isLiving) : '',
                        extra?.(id),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <aside
      className={cn(
        'glass pointer-events-auto absolute z-20 flex animate-pop-in flex-col overflow-hidden rounded-[22px]',
        compact
          ? 'inset-x-2 bottom-[calc(10rem+env(safe-area-inset-bottom))] max-h-[52dvh]'
          : 'right-3 top-[5.25rem] max-h-[calc(100dvh-7rem)] w-[22rem]',
      )}
      aria-label={place.name}
    >
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5">
        <div className="min-w-0">
          <h2 className="serif text-xl leading-snug text-ink">{place.name}</h2>
          {place.address && place.address !== place.name && (
            <p className="truncate text-xs text-muted">{place.address}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="quiet" size="icon-sm" aria-label={m.map_fly_here()} onClick={onFly}>
            <LocateFixed className="size-4" aria-hidden />
          </Button>
          <Button variant="quiet" size="icon-sm" aria-label={m.close()} onClick={onClose}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </header>
      <div className="scroll-quiet flex flex-col gap-4 overflow-y-auto px-2 py-3">
        {group(m.map_kind_birth(), births, 'var(--color-accent)')}
        {group(m.map_kind_grave(), graves, 'var(--color-kind-grave)', (id) => graveDetail.get(id))}
      </div>
    </aside>
  );
}
