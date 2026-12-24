import type { SessionUser } from '@family-tree/shared';
import { familyNameFor } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Bell, Cake, LogOut, Settings } from 'lucide-react';
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { LedText } from '@/components/lights/LedText';
import { useNotices } from '@/components/notices/NoticeProvider';
import { BrandMark } from '@/components/shell/BrandMark';
import { destinations } from '@/components/shell/destinations';
import { GameLights } from '@/components/start/GameLights';
import { KinArt } from '@/components/start/KinArt';
import { inFirstNight } from '@/components/tour/first-night';
import { api } from '@/lib/api';
import { signOut } from '@/lib/auth-client';
import { nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { hasGpu } from '@/lib/gpu';
import { rememberSide, type Side } from '@/lib/side';
import { cn, prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 選んだ扉が広がりきるまで。 */
const OPEN_MS = 520;

/**
 * ログインしたあとの、いちばん最初の画面。左の扉は家系図、右の扉はゲーム。
 * 家系図の扉には本人の本当の家族を、ゲームの扉には灯りの絵を描く。
 */
export function StartPage({ me }: { me: SessionUser }) {
  const locale = getLocale();
  const navigate = useNavigate();
  const [display] = useDisplaySettings();
  const [near, setNear] = useState<Side | null>(null);
  const [chosen, setChosen] = useState<Side | null>(null);
  const timer = useRef(0);
  const unread = useNotices().inbox?.unread ?? 0;
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings, staleTime: 300_000 });
  const decor = useQuery({
    queryKey: ['plaza-decor', null],
    queryFn: () => api.plazaDecor(),
    staleTime: 15 * 60_000,
    retry: false,
  });
  // 登録したばかりの人には「ようこそ」。どちらか分かるまでは、挨拶を出さない（途中で変えない）。
  const onboarding = useQuery({
    queryKey: ['onboarding'],
    queryFn: api.onboarding,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const newcomer = !!onboarding.data && inFirstNight(onboarding.data.tours);
  useEffect(() => {
    // 扉が開ききったときに、すぐ中が見えるように、ひろばの画面を先に読んでおく。
    const load = window.setTimeout(() => {
      if (!hasGpu()) return;
      void import('@/routes/PlazaLayout').catch(() => undefined);
      void import('@/routes/PlazaPage').catch(() => undefined);
    }, 2500);
    return () => {
      window.clearTimeout(load);
      window.clearTimeout(timer.current);
    };
  }, []);

  const people = tree.data?.persons ?? [];
  const self = people.find((person) => person.id === me.personId);
  const name = self ? nameOf(self, { locale, calendar: display.calendar }, true) : '';
  const birthdays = decor.data?.decor?.birthdays.map((person) => person.name) ?? [];
  const familyName = settings.data ? familyNameFor(settings.data.familyName, locale) : m.app_name();
  const greeting = newcomer
    ? name
      ? m.start_greeting_new({ name })
      : m.start_greeting_new_plain()
    : name
      ? m.start_greeting({ name })
      : m.start_greeting_plain();
  const center = self?.id ?? tree.data?.rootPersonId ?? people[0]?.id;

  const choose = (side: Side, event: MouseEvent) => {
    // 新しいタブで開くときなどは、ふつうのリンクのまま。
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (chosen) return;
    rememberSide(side);
    const go = () => void navigate({ to: destinations[side][0].to, search: {} });
    if (prefersReducedMotion()) return go();
    setChosen(side);
    timer.current = window.setTimeout(go, OPEN_MS);
  };

  const door = (side: Side) => ({
    side,
    chosen,
    near,
    onNear: setNear,
    onChoose: choose,
  });

  return (
    <main className="start-page flex min-h-dvh flex-col overflow-hidden bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] md:px-6 md:pt-6">
      <header
        className={cn(
          'mx-auto w-full max-w-[96rem] px-2 transition-opacity duration-300 md:px-1',
          chosen && 'opacity-0',
        )}
      >
        <p className="flex items-center gap-2 text-muted">
          <BrandMark className="size-5 text-accent" />
          <span className="serif truncate text-[0.95rem]">{familyName}</span>
        </p>
        <div className="mt-3 animate-rise-in md:mt-5 md:flex md:items-end md:justify-between md:gap-8">
          <h1 className="serif text-[1.625rem] leading-tight text-ink md:text-[2.5rem]">
            {onboarding.isPending || tree.isPending ? '\u00a0' : <LedText>{greeting}</LedText>}
          </h1>
          <p className="mt-1 text-[0.95rem] text-muted md:mb-1.5 md:text-base">
            {m.start_question()}
          </p>
        </div>
      </header>

      <div className="mx-auto mt-4 flex w-full max-w-[96rem] flex-1 flex-col gap-3 md:mt-6 md:flex-row md:gap-4">
        <Door
          {...door('family')}
          title={m.side_family()}
          lead={m.start_family_lead()}
          note={
            birthdays.length > 0 ? (
              <>
                <Cake aria-hidden />
                {m.start_birthday({ names: birthdays.join(locale === 'ja' ? '・' : ', ') })}
              </>
            ) : people.length > 0 ? (
              m.start_family_count({ count: people.length })
            ) : null
          }
          art={
            tree.data && center ? (
              <div className="absolute bottom-8 left-[50%] right-4 top-14 md:inset-x-[7%] md:bottom-[45%] md:top-[9%]">
                <KinArt tree={tree.data} centerId={center} />
              </div>
            ) : null
          }
        />
        <Door
          {...door('games')}
          title={m.side_games()}
          lead={m.start_games_lead()}
          note={
            unread > 0 ? (
              <>
                <Bell aria-hidden />
                {m.start_unread({ count: unread })}
              </>
            ) : null
          }
          art={<GameLights lively={near === 'games' || chosen === 'games'} />}
        />
      </div>

      <footer
        className={cn(
          'mx-auto mt-3 flex w-full max-w-[96rem] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 text-sm text-muted transition-opacity duration-300 md:px-1',
          chosen && 'opacity-0',
        )}
      >
        <p className="hidden sm:block">{m.start_switch_note()}</p>
        <div className="-mx-2 flex items-center gap-1 max-sm:w-full max-sm:justify-center">
          <Link
            to="/settings"
            className="tap inline-flex items-center gap-2 rounded-button px-3 transition-colors hover:bg-sunken/70 hover:text-ink"
          >
            <Settings className="size-4" aria-hidden />
            {m.settings()}
          </Link>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              window.location.href = '/login';
            }}
            className="tap inline-flex items-center gap-2 rounded-button px-3 transition-colors hover:bg-sunken/70 hover:text-ink"
          >
            <LogOut className="size-4" aria-hidden />
            {m.sign_out()}
          </button>
        </div>
      </footer>
    </main>
  );
}

function Door({
  side,
  title,
  lead,
  note,
  art,
  chosen,
  near,
  onNear,
  onChoose,
}: {
  side: Side;
  title: string;
  lead: string;
  note: ReactNode;
  art: ReactNode;
  chosen: Side | null;
  near: Side | null;
  onNear: (side: Side | null) => void;
  onChoose: (side: Side, event: MouseEvent) => void;
}) {
  const [home, ...rest] = destinations[side];
  return (
    <section
      aria-label={title}
      data-side={side}
      data-near={near === side || undefined}
      data-state={chosen ? (chosen === side ? 'open' : 'gone') : undefined}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onNear(side)}
      onPointerLeave={() => onNear(null)}
      onFocus={() => onNear(side)}
      onBlur={() => onNear(null)}
      className="start-door group"
    >
      {art}
      <div className="start-door-shade" aria-hidden />
      {/* 扉の全体が1つのリンク。下の小さなリンクだけ、その上に重ねる。 */}
      <Link
        to={home.to}
        search={{}}
        onClick={(event) => onChoose(side, event)}
        data-tour={`start-${side}`}
        aria-label={title}
        className="absolute inset-0 z-10 rounded-[inherit] -outline-offset-4"
      />
      <div className="start-door-words">
        {note && (
          <p className="start-door-note inline-flex items-center gap-1.5 text-xs max-md:absolute max-md:left-5 max-md:top-4 md:mb-3 md:text-sm [&_svg]:size-3.5">
            {note}
          </p>
        )}
        <p className="serif flex items-center gap-3 text-[1.75rem] leading-[1.1] max-md:max-w-[44%] md:leading-none md:text-[clamp(2.25rem,3.6vw,3.5rem)]">
          {title}
          <ArrowRight
            className="hidden size-7 transition-transform duration-500 ease-[var(--ease-out-expo)] group-data-[near]:translate-x-2 md:block"
            aria-hidden
          />
        </p>
        <p className="start-door-lead mt-2 max-w-[24rem] text-sm leading-relaxed max-md:max-w-[44%] md:mt-3 md:text-base">
          {lead}
        </p>
        <ul className="relative z-20 mt-5 hidden flex-wrap gap-2 md:flex">
          {rest.map((place) => (
            <li key={place.to}>
              <Link
                to={place.to}
                search={{}}
                className="start-door-chip inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm [&_svg]:size-4"
              >
                <span aria-hidden>{place.icon}</span>
                {place.label()}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
