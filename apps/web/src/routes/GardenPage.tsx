import {
  type FlowerId,
  type GardenBed,
  type GardenView,
  type Stem,
  type VisitorId,
  varietyKey,
  varietyOf,
  visitors as visitorSpecs,
} from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  BookOpen,
  Cake,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  Droplet,
  Droplets,
  Moon,
  MoonStar,
  Search,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BedCard, type CardMode, flowerName } from '@/components/plaza/garden/GardenCard';
import { GardenDex, RarityMark, Thumb } from '@/components/plaza/garden/GardenDex';
import { POUR_SECONDS } from '@/components/plaza/garden/GardenEffects';
import { type GardenInsets, GardenScene } from '@/components/plaza/garden/GardenScene';
import {
  type BedEvent,
  gardenLayout,
  pageOf,
  placeBeds,
  TagRegistry,
} from '@/components/plaza/garden/layout';
import { useGardenThumbs } from '@/components/plaza/garden/thumbs';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import {
  eveningPalette,
  overcastPalette,
  plazaPalette,
  seasonalPalette,
} from '@/components/plaza/palette';
import { detectQuality } from '@/components/plaza/quality';
import { textOf } from '@/components/plaza/ui/ItemIcon';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { ApiError, api } from '@/lib/api';
import { useDarkTheme, useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/**
 * みんなの花壇（rnakaa/family-tree#45）。ひろばの西の、生け垣のアーチの先。
 * 生きている家族1人ずつの花壇に、種をまき、水をやる。花壇はページごとに並び、
 * 左右の矢印か、横にすべらせてページを変える。dateOverride は開発用の日付。
 */

/** その日の天気（夜は月）。 */
function SkyMark({ view }: { view: GardenView }) {
  const [Icon, label] = {
    sunny: view.evening
      ? ([MoonStar, m.garden_weather_night()] as const)
      : ([Sun, m.garden_weather_sunny()] as const),
    cloudy: [Cloud, m.garden_weather_cloudy()] as const,
    rain: [CloudRain, m.garden_weather_rain()] as const,
    snow: [Snowflake, m.garden_weather_snow()] as const,
  }[view.weather];
  return (
    <span
      className="glass flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm text-ink"
      data-testid="garden-weather"
      data-weather={view.weather}
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only md:not-sr-only">{label}</span>
    </span>
  );
}

/** 並びは、開いたときのまま（植えても、花壇が別のページへ跳ばないように）。 */
function useStableOrder(view: GardenView | undefined): GardenBed[] {
  const order = useRef<Map<string, number> | null>(null);
  return useMemo(() => {
    const beds = view?.beds ?? [];
    if (!order.current && beds.length > 0) {
      order.current = new Map(beds.map((bed, index) => [bed.personId, index]));
    }
    const rank = order.current ?? new Map<string, number>();
    return [...beds].sort(
      (a, b) =>
        (rank.get(a.personId) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.personId) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [view]);
}

export function GardenPage({ dateOverride }: { dateOverride?: string }) {
  const { setLocation, cover, reveal } = usePlaza();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dark = useDarkTheme();
  const quality = useMemo(detectQuality, []);
  const portrait = useMediaQuery('(max-aspect-ratio: 1/1)');
  const layout = useMemo(() => gardenLayout(portrait), [portrait]);
  const pageSize = layout.columns * layout.rows;

  // ひろばには立っていない（図鑑と同じ）。入口から来たときは、暗くなっているので明るくする。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => {
    setLocation({ kind: 'away' });
    reveal();
  }, []);

  const key = ['plaza-garden', dateOverride ?? null];
  const garden = useQuery({
    queryKey: key,
    queryFn: () => api.plazaGarden(dateOverride),
    refetchInterval: dateOverride ? false : 30_000,
  });
  const beds = useStableOrder(garden.data);
  const pages = Math.max(1, Math.ceil(beds.length / pageSize));

  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<CardMode>('view');
  const [dexOpen, setDexOpen] = useState(false);
  const [revealed, setReveal] = useState<{
    flower: FlowerId;
    variety: string;
    isNew: boolean;
    at: number;
  } | null>(null);
  const compact = !useMediaQuery('(min-width: 768px)');
  const thumb = useGardenThumbs(!!garden.data);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<{ text: string; at: number } | null>(null);
  const [watering, setWatering] = useState<{ personId: string; at: number } | null>(null);
  const [bloom, setBloom] = useState<{
    personId: string;
    at: number;
    colors: string[];
  } | null>(null);
  const events = useRef(new Map<string, BedEvent>());
  const tags = useMemo(() => new TagRegistry(), []);

  const indexOf = (personId: string) => beds.findIndex((bed) => bed.personId === personId);
  const chosen = selected ? beds.find((bed) => bed.personId === selected) : undefined;

  // 画面の向きが変わってページの大きさが変わっても、選んだ花壇（なければ、いまの先頭）を見せる。
  const anchor = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: ページの大きさが変わったときだけ
  useEffect(() => {
    const index = selected ? indexOf(selected) : anchor.current;
    setPage(pageOf(Math.max(0, index), layout));
  }, [pageSize]);
  useEffect(() => {
    anchor.current = page * pageSize;
  }, [page, pageSize]);

  const say = (text: string) => setToast({ text, at: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setReveal(null), 6500);
    return () => clearTimeout(timer);
  }, [revealed]);

  const select = (personId: string | null) => {
    setSelected(personId);
    setMode('view');
    if (!personId) return;
    const index = indexOf(personId);
    if (index >= 0) setPage(pageOf(index, layout));
  };
  const turn = (delta: number) => {
    setSelected(null);
    setMode('view');
    setPage((current) => Math.min(pages - 1, Math.max(0, current + delta)));
  };

  /** 花壇1つを、届いた新しい中身に入れかえる。 */
  const replace = (bed: GardenBed) =>
    queryClient.setQueryData<GardenView>(key, (old) =>
      old
        ? { ...old, beds: old.beds.map((entry) => (entry.personId === bed.personId ? bed : entry)) }
        : old,
    );

  const failure = (error: unknown) =>
    say(error instanceof ApiError ? error.message : m.garden_failed());

  const mark = (personId: string, kind: BedEvent['kind']) =>
    events.current.set(personId, { personId, kind, at: performance.now() });
  /** かご・種・図鑑を読み直す（花壇の並びは、開いたときのまま）。 */
  const refresh = () => void queryClient.invalidateQueries({ queryKey: key });

  const water = useMutation({
    mutationFn: (personId: string) => api.waterBed(personId, dateOverride),
    onSuccess: (result, personId) => {
      const now = performance.now();
      setWatering({ personId, at: now });
      const before = beds.find((bed) => bed.personId === personId)?.plant?.growth.stage;
      const after = result.bed.plant?.growth.stage;
      const flower = result.bed.plant ? flowerName(result.bed.plant.flower) : '';
      // 水がかかってから、育つ・咲く・起きる。
      setTimeout(
        () => {
          replace(result.bed);
          const kind: BedEvent['kind'] = result.bloomed
            ? 'bloom'
            : result.woke
              ? 'wake'
              : before !== after
                ? 'grow'
                : 'water';
          mark(personId, kind);
          if (!result.bloomed) return;
          say(m.garden_toast_bloomed({ flower }));
          const plant = result.bed.plant;
          const look = plant && varietyOf(plant.flower, plant.variety);
          setBloom({
            personId,
            at: performance.now(),
            colors: look ? [look.tip, look.base, look.tip] : ['#ffffff'],
          });
          // 花が開ききってから、何色だったかを見せる。
          const color = result.reveal;
          if (color) setTimeout(() => setReveal({ ...color, at: Date.now() }), 1500);
          refresh();
        },
        (POUR_SECONDS - 0.9) * 1000,
      );
      if (!result.bloomed) say(result.woke ? m.garden_toast_woke() : m.garden_toast_watered());
    },
    onError: failure,
  });

  const plant = useMutation({
    mutationFn: (input: { personId: string; flower: FlowerId; hybrid: boolean }) =>
      api.plantSeed(input.personId, input.flower, input.hybrid, dateOverride),
    onSuccess: ({ bed }, { flower }) => {
      replace(bed);
      mark(bed.personId, 'grow');
      setMode('view');
      say(m.garden_toast_planted({ flower: flowerName(flower) }));
      refresh();
    },
    onError: failure,
  });

  const cut = useMutation({
    mutationFn: (personId: string) => api.cutBed(personId, dateOverride),
    onSuccess: ({ bed, stem, count }) => {
      replace(bed);
      mark(bed.personId, 'cut');
      say(m.garden_toast_cut({ flower: flowerName(stem.flower), count }));
      refresh();
    },
    onError: failure,
  });

  const cross = useMutation({
    mutationFn: (input: { personId: string; withId: string }) =>
      api.crossBeds(input.personId, input.withId, dateOverride),
    onSuccess: ({ flower }) => {
      setMode('view');
      say(m.garden_toast_crossed({ flower: flowerName(flower) }));
      refresh();
    },
    onError: failure,
  });

  const bouquet = useMutation({
    mutationFn: (input: { personId: string; stems: Stem[]; message: string }) =>
      api.giveBouquet(input.personId, { stems: input.stems, message: input.message }, dateOverride),
    onSuccess: ({ bed }) => {
      replace(bed);
      setMode('view');
      say(m.garden_toast_bouquet({ name: bed.name }));
      refresh();
    },
    onError: failure,
  });

  const meet = useMutation({
    mutationFn: (id: VisitorId) => api.meetVisitor(id, dateOverride),
    onSuccess: ({ isNew }, id) => {
      const name = textOf(visitorSpecs[id].name);
      say(isNew ? m.garden_visitor_met({ name }) : m.garden_visitor_here({ name }));
      if (isNew) refresh();
    },
    onError: failure,
  });
  const busy = [water, plant, cut, cross, bouquet].some((action) => action.isPending);
  const guests = garden.data?.visitors ?? NO_GUESTS;
  const met = useMemo(
    () => new Set(garden.data?.finds.flatMap((f) => (f.kind === 'visitor' ? [f.key] : []))),
    [garden.data?.finds],
  );

  // 水をまっている花壇（植わっていて、自分が今日まだ水をやっていない）。選んだ花壇の次から順に。
  const thirsty = beds.filter((bed) => bed.plant && !bed.wateredByMe);
  const nextThirsty = () => {
    if (thirsty.length === 0) return;
    const from = selected ? indexOf(selected) : page * pageSize - 1;
    const next = thirsty.find((bed) => indexOf(bed.personId) > from) ?? thirsty[0];
    if (next) select(next.personId);
  };
  const mine = beds.find((bed) => bed.mine);
  // まだ1つも植わっていなければ、水やりの代わりに、種をまける花壇（自分の花壇か、最初の花壇）へ。
  const bare = beds.length > 0 && !beds.some((bed) => bed.plant);
  const firstBed = mine ?? beds[0];
  const birthday = beds.find((bed) => bed.birthday);
  const showBanner = !!birthday && !chosen && !searching;

  const results = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return [];
    return beds.filter((bed) => bed.name.toLowerCase().includes(text)).slice(0, 8);
  }, [beds, query]);

  // 横にすべらせて、ページを変える（押しただけなら、花壇を選ぶ）。
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (event: React.PointerEvent) => {
    swipe.current = { x: event.clientX, y: event.clientY, moved: false };
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) turn(dx < 0 ? 1 : -1);
  };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest('input, textarea')) return;
      if (event.key === 'ArrowRight') turn(1);
      else if (event.key === 'ArrowLeft') turn(-1);
      else if (event.key === 'Escape') select(null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const palette = useMemo(() => {
    const base = plazaPalette(dark);
    const season = garden.data?.season;
    const seasonal = season ? seasonalPalette(base, season) : base;
    const timed = garden.data?.evening && !dark ? eveningPalette(seasonal) : seasonal;
    const weather = garden.data?.weather ?? 'sunny';
    return weather === 'sunny' ? timed : overcastPalette(timed);
  }, [dark, garden.data?.season, garden.data?.evening, garden.data?.weather]);

  const placed = useMemo(() => placeBeds(beds, page, layout), [beds, page, layout]);

  // 上のボタン（と誕生日の知らせ）、下のページ送り、選んだ花壇のカード（スマホでは下、PC では右）が
  // 重なるところ。庭は、その残りに写す。
  const topBar = useRef<HTMLButtonElement>(null);
  const banner = useRef<HTMLDivElement>(null);
  const bottomBar = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<GardenInsets>({ top: 72, bottom: 140, right: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 誕生日の知らせやカードが出たり消えたりしたら、測り直す
  useEffect(() => {
    const measure = () => {
      const top = Math.max(
        topBar.current?.getBoundingClientRect().bottom ?? 0,
        banner.current?.getBoundingClientRect().bottom ?? 0,
      );
      const pager = bottomBar.current?.getBoundingClientRect().top ?? window.innerHeight;
      let bottom = Math.max(0, window.innerHeight - pager) + 10;
      let right = 0;
      const card = cardBox.current?.getBoundingClientRect();
      if (card && card.height > 0) {
        if (window.matchMedia('(min-width: 768px)').matches) {
          right = Math.max(0, window.innerWidth - card.left) + 10;
        } else {
          bottom = Math.max(bottom, window.innerHeight - card.top + 10);
        }
      }
      const next = {
        top: Math.round(top + 10),
        bottom: Math.round(bottom),
        right: Math.round(right),
      };
      setInsets((current) =>
        current.top === next.top && current.bottom === next.bottom && current.right === next.right
          ? current
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [topBar.current, banner.current, bottomBar.current, cardBox.current]) {
      if (element) observer.observe(element);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [showBanner, selected]);

  const leave = async () => {
    await cover();
    await navigate({ to: '/plaza' });
  };

  return (
    <div
      className="garden-page fixed inset-0 overflow-hidden"
      data-testid="garden-page"
      data-page={page}
      data-pages={pages}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      {garden.data && beds.length > 0 && (
        <GardenScene
          placed={placed}
          layout={layout}
          page={page}
          sky={garden.data}
          palette={palette}
          quality={quality}
          selected={selected}
          visitors={guests}
          tags={tags}
          events={events}
          watering={watering}
          bloom={bloom}
          insets={insets}
          onBed={(personId) => select(personId === selected ? null : personId)}
        />
      )}

      {/* 花壇の名札（押すと、その花壇を選ぶ）。 */}
      <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
        {placed.map(({ bed }) => (
          <button
            key={bed.personId}
            type="button"
            ref={(element) => tags.set(bed.personId, element)}
            onClick={() => select(bed.personId === selected ? null : bed.personId)}
            aria-pressed={bed.personId === selected}
            aria-label={m.garden_bed_label({ name: bed.name })}
            data-testid="garden-bed"
            data-person={bed.personId}
            data-stage={bed.plant?.growth.stage ?? 'empty'}
            data-sleeping={bed.plant?.growth.sleeping ? 'true' : 'false'}
            data-watered={bed.wateredByMe ? 'true' : 'false'}
            data-birthday={bed.birthday ? 'true' : 'false'}
            className={cn(
              'garden-tag',
              bed.mine && 'garden-tag--mine',
              bed.personId === selected && 'garden-tag--selected',
            )}
            style={{ opacity: 0 }}
          >
            {bed.birthday && <Cake className="size-3.5 shrink-0" aria-hidden />}
            <span className="truncate" translate="no">
              {bed.name}
            </span>
            {bed.plant &&
              (bed.plant.growth.sleeping ? (
                <Moon className="size-3.5 shrink-0 opacity-70" aria-hidden />
              ) : bed.wateredByMe ? (
                <Check className="size-3.5 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <Droplet className="size-3.5 shrink-0 text-sky-500" aria-hidden />
              ))}
          </button>
        ))}
      </div>

      {/* いま来ている生き物（押すと、図鑑に載る）。 */}
      <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
        {guests.map(({ id }) => (
          <button
            key={id}
            type="button"
            ref={(element) => tags.set(`visitor:${id}`, element)}
            onClick={() => meet.mutate(id)}
            aria-label={
              met.has(id)
                ? m.garden_visitor_here({ name: textOf(visitorSpecs[id].name) })
                : m.garden_visitor_unknown()
            }
            data-testid="garden-visitor"
            data-visitor={id}
            data-met={met.has(id) ? 'true' : 'false'}
            className={cn('garden-visitor', !met.has(id) && 'garden-visitor--new')}
            style={{ opacity: 0 }}
          >
            {met.has(id) ? (
              <Thumb src={thumb(id)} className="size-8" />
            ) : (
              <Sparkles className="size-5" aria-hidden />
            )}
          </button>
        ))}
      </div>

      {/* 上：ひろばへ戻る・さがす・自分の花壇。 */}
      <div className="pointer-events-none absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex items-start justify-between gap-2 md:top-[5.25rem]">
        <button
          ref={topBar}
          type="button"
          onClick={() => void leave()}
          data-testid="garden-leave"
          className="glass pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          <span className="sr-only md:not-sr-only">{m.garden_back()}</span>
        </button>
        {garden.data && <SkyMark view={garden.data} />}
        <div className="pointer-events-auto ml-auto flex min-w-0 flex-col items-end gap-2">
          <div className="flex gap-2">
            {mine && (
              <Button
                variant="glass"
                size="sm"
                className="rounded-full"
                onClick={() => select(mine.personId)}
                data-testid="garden-mine"
              >
                <Sprout className="size-4" aria-hidden />
                {m.garden_mine()}
              </Button>
            )}
            {garden.data && (
              <Button
                variant="glass"
                size="sm"
                className="rounded-full"
                onClick={() => setDexOpen(true)}
                aria-label={m.garden_dex()}
                data-testid="garden-dex-open"
              >
                <BookOpen className="size-4" aria-hidden />
                <span className="tabular-nums">{garden.data.finds.length}</span>
              </Button>
            )}
            <Button
              variant="glass"
              size="icon-sm"
              className="rounded-full"
              aria-label={m.garden_search()}
              aria-expanded={searching}
              onClick={() => setSearching((open) => !open)}
              data-testid="garden-search"
            >
              <Search className="size-4" aria-hidden />
            </Button>
          </div>
          {searching && (
            <div className="glass w-[min(18rem,calc(100vw-1.5rem))] animate-rise-in rounded-[20px] p-3">
              <input
                // biome-ignore lint/a11y/noAutofocus: さがすボタンを押したら、すぐ打てるように
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={m.garden_search_placeholder()}
                aria-label={m.garden_search_placeholder()}
                data-testid="garden-search-input"
                className="w-full rounded-[12px] bg-surface px-3 py-2 text-sm text-ink"
              />
              {query.trim() && (
                <ul className="garden-scroll mt-2 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                  {results.length === 0 ? (
                    <li className="px-2 py-1.5 text-sm text-muted">{m.garden_search_none()}</li>
                  ) : (
                    results.map((bed) => (
                      <li key={bed.personId}>
                        <button
                          type="button"
                          onClick={() => {
                            select(bed.personId);
                            setSearching(false);
                            setQuery('');
                          }}
                          data-testid="garden-search-result"
                          data-person={bed.personId}
                          className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-sm text-ink hover:bg-sunken/70"
                        >
                          <Sprout className="size-4 shrink-0 text-accent" aria-hidden />
                          <span className="truncate" translate="no">
                            {bed.name}
                          </span>
                          <span className="ml-auto shrink-0 text-xs text-subtle">
                            {bed.plant ? flowerName(bed.plant.flower) : m.garden_empty_short()}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 誕生日の人がいれば、その花壇へ。 */}
      {birthday && showBanner && (
        <div
          ref={banner}
          className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex justify-center px-4 md:top-[8.75rem]"
        >
          <button
            type="button"
            onClick={() => select(birthday.personId)}
            data-testid="garden-birthday"
            className="glass pointer-events-auto flex max-w-full items-center gap-2 rounded-[22px] px-4 py-2 text-sm text-ink"
          >
            <Cake className="size-4 shrink-0 text-accent" aria-hidden />
            {/* 長い名前や言語でも、2行に折り返して全部読めるようにする。 */}
            <span className="text-balance text-left leading-snug">
              {m.garden_birthday_banner({ name: birthday.name })}
            </span>
          </button>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none absolute inset-x-0 top-[16vh] z-30 flex justify-center px-6">
          <p
            key={toast.at}
            role="status"
            data-testid="garden-toast"
            className="glass animate-rise-in rounded-full px-5 py-2.5 text-sm font-medium text-ink shadow-float"
          >
            {toast.text}
          </p>
        </div>
      )}

      {revealed && <RevealCard found={revealed} thumb={thumb} onClose={() => setReveal(null)} />}

      {garden.isPending && (
        <div className="absolute inset-0 grid place-items-center">
          <p className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm text-ink">
            <Spinner className="size-4" />
            {m.garden_loading()}
          </p>
        </div>
      )}
      {garden.data && beds.length === 0 && (
        <div className="absolute inset-0 grid place-items-center px-6">
          <p className="glass max-w-sm rounded-[22px] px-5 py-4 text-center text-sm text-ink">
            {m.garden_empty()}
          </p>
        </div>
      )}

      {/* 選んだ花壇のカード（スマホでは下、PC では右）と、ページ送り。 */}
      {chosen && (
        <div
          ref={cardBox}
          className="pointer-events-none absolute inset-x-0 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-3 md:inset-x-auto md:bottom-24 md:right-6 md:w-[26rem] md:px-0"
        >
          <BedCard
            key={chosen.personId}
            bed={chosen}
            beds={beds}
            view={garden.data!}
            mode={mode}
            busy={busy}
            thumb={thumb}
            onMode={setMode}
            onWater={() => water.mutate(chosen.personId)}
            onPlant={(flower, hybrid) =>
              plant.mutate({ personId: chosen.personId, flower, hybrid })
            }
            onCut={() => cut.mutate(chosen.personId)}
            onCross={(withId) => cross.mutate({ personId: chosen.personId, withId })}
            onBouquet={(stems, message) =>
              bouquet.mutate({ personId: chosen.personId, stems, message })
            }
            onClose={() => select(null)}
          />
        </div>
      )}
      <div
        ref={bottomBar}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-2 px-3 md:bottom-6"
      >
        {beds.length > 0 && (
          <div className="glass pointer-events-auto flex items-center gap-1 rounded-full p-1">
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={m.garden_prev()}
              disabled={page === 0}
              onClick={() => turn(-1)}
              data-testid="garden-prev"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </Button>
            <span
              className="min-w-[3.25rem] whitespace-nowrap text-center md:min-w-[4.5rem] text-sm tabular-nums text-ink"
              data-testid="garden-page-label"
            >
              {m.garden_page({ page: page + 1, pages })}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={m.garden_next()}
              disabled={page >= pages - 1}
              onClick={() => turn(1)}
              data-testid="garden-next"
            >
              <ChevronRight className="size-5" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              disabled={thirsty.length === 0 && !bare}
              onClick={bare ? () => firstBed && select(firstBed.personId) : nextThirsty}
              data-testid="garden-next-thirsty"
            >
              {bare ? (
                <Sprout className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
              ) : (
                <Droplets className="size-4 text-sky-500" aria-hidden />
              )}
              {bare
                ? m.garden_plant_first()
                : thirsty.length > 0
                  ? m.garden_next_thirsty({ count: thirsty.length })
                  : m.garden_all_watered()}
            </Button>
          </div>
        )}
      </div>
      {garden.data && (
        <GardenDex
          open={dexOpen}
          onClose={() => setDexOpen(false)}
          view={garden.data}
          thumb={thumb}
          compact={compact}
        />
      )}
    </div>
  );
}

const NO_GUESTS: GardenView['visitors'] = [];

/** はじめて咲いた花の色を、大きく見せる。 */
function RevealCard({
  found,
  thumb,
  onClose,
}: {
  found: { flower: FlowerId; variety: string; isNew: boolean };
  thumb: (key: string) => string | undefined;
  onClose: () => void;
}) {
  const look = varietyOf(found.flower, found.variety);
  if (!look) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(16vh+3.5rem)] z-30 flex justify-center px-6">
      <button
        type="button"
        onClick={onClose}
        data-testid="garden-reveal"
        data-variety={look.id}
        className={cn(
          'garden-reveal glass pointer-events-auto animate-pop-in',
          look.rarity !== 'common' && 'garden-reveal--rare',
        )}
      >
        <span className="text-xs tracking-wide text-muted">
          {found.isNew ? m.garden_reveal_new() : m.garden_reveal_again()}
        </span>
        <Thumb src={thumb(varietyKey(found.flower, look.id))} className="size-32" />
        <span className="serif text-2xl leading-tight text-ink">{textOf(look.name)}</span>
        <span className="flex items-center gap-1.5 text-sm text-muted">
          {flowerName(found.flower)}
          <RarityMark rarity={look.rarity} />
        </span>
      </button>
    </div>
  );
}
