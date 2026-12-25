import { familyNameFor } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { ArrowLeftRight, Search, Settings } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { NoticeBell } from '@/components/notices/NoticeBell';
import { useNotices } from '@/components/notices/NoticeProvider';
import { Hint, Kbd } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { gamesFound, lastSide, type Side, sideOf } from '@/lib/side';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { BrandMark } from './BrandMark';
import { useCommandPalette } from './CommandPalette';
import { activeTab, destinations, sideIcon } from './destinations';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** 反対の側へ移るボタンの、行き先と文。 */
const crossing: Record<
  Side,
  { to: '/' | '/plaza'; name: () => string; short: () => string; label: () => string }
> = {
  family: { to: '/', name: m.side_family, short: m.nav_tree_short, label: m.side_to_family },
  games: { to: '/plaza', name: m.side_games, short: m.side_games, label: m.side_to_games },
};

/**
 * 画面の移動。PCは上に浮かぶ小さな棒、スマホは親指の届く下のタブ。
 * いまいる側（家系図かゲーム）の画面だけを並べ、反対の側へは、端のボタン1つで移る。
 * どちらも家系図の邪魔をしないよう、すりガラスで浮かせる。
 */
export function NavBar() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const palette = useCommandPalette();
  const unread = useNotices().inbox?.unread ?? 0;
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings, staleTime: 300_000 });
  // 一族の名前をまだ決めていなければ、その言語の既定の名前にする。
  const familyName = settings.data
    ? familyNameFor(settings.data.familyName, getLocale())
    : m.app_name();

  // 設定のように、どちらの側でもない画面では、前にいた側のまま。
  const side = sideOf(path) ?? lastSide() ?? 'family';
  const other: Side = side === 'family' ? 'games' : 'family';
  const tabs = destinations[side];
  const active = activeTab(path);
  const inSettings = path.startsWith('/settings');
  const cross = crossing[other];
  // 知らせのほとんどは、ゲームの側で起きたこと。家系図の側では、移るボタンに印を付ける。
  const dotOnSwitch = other === 'games' && unread > 0;
  // ゲームへの入口はこのボタンだけなので、まだ開いたことのない人には、そっと光らせて気づいてもらう。
  const inviting = other === 'games' && !gamesFound();

  return (
    <>
      {/* PC：左に一族の名前とページ、右に検索と設定。 */}
      <div
        className="pointer-events-none fixed inset-x-3 top-3 z-30 hidden items-start justify-between gap-3 md:flex"
        style={{ viewTransitionName: 'app-nav' }}
      >
        <nav
          aria-label={m.nav_label()}
          data-side={side}
          className="glass pointer-events-auto flex items-center gap-0.5 rounded-[18px] p-1.5 lg:gap-1"
        >
          <Hint label={m.nav_home()} side="bottom">
            <Link
              to="/"
              search={{ person: undefined }}
              aria-label={m.nav_home()}
              className="flex min-h-10 items-center gap-2 rounded-[12px] px-2.5 text-ink transition-colors hover:bg-sunken/70"
            >
              <BrandMark className="size-5 text-accent" />
              <span className="serif hidden max-w-[12rem] truncate text-[0.95rem] xl:inline beside:hidden">
                {familyName}
              </span>
            </Link>
          </Hint>
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          {tabs.map((tab) => {
            const current = active === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                search={{}}
                aria-current={current ? 'page' : undefined}
                data-tour={tab.tour}
                className={cn(
                  'relative flex min-h-10 items-center gap-2 whitespace-nowrap rounded-[12px] px-2.5 text-sm transition-colors lg:px-3.5 [&_svg]:size-4',
                  current ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {current && (
                  <motion.span
                    layoutId={`nav-desktop-${side}`}
                    className="absolute inset-0 rounded-[12px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08),0_2px_8px_-3px_rgb(0_0_0/0.12)] dark:bg-raised"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    aria-hidden
                  />
                )}
                <span className="relative hidden lg:inline" aria-hidden>
                  {tab.icon}
                </span>
                <span className="beside-narrow:sr-only relative font-medium">{tab.label()}</span>
              </Link>
            );
          })}
          <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
          <Link
            to={cross.to}
            search={{}}
            aria-label={cross.label()}
            title={cross.label()}
            data-tour="nav-switch"
            data-inviting={inviting || undefined}
            className="nav-switch relative flex min-h-10 items-center gap-2 whitespace-nowrap rounded-[12px] bg-accent-soft px-3 text-sm font-medium text-accent transition-[background-color,transform] duration-200 hover:bg-[color-mix(in_oklab,var(--color-accent)_18%,transparent)] active:scale-[0.97] [&_svg]:size-4"
          >
            <span aria-hidden>{sideIcon[other]}</span>
            {cross.name()}
            <ArrowLeftRight className="hidden opacity-60 xl:block beside:hidden" aria-hidden />
            {dotOnSwitch && <UnreadDot className="right-1 top-1" />}
          </Link>
        </nav>

        <div
          className="glass pointer-events-auto flex shrink-0 items-center gap-1 rounded-[18px] p-1.5 transition-[margin] duration-300 ease-[var(--ease-out-expo)]"
          style={{ marginRight: 'var(--panel-offset, 0px)' }}
        >
          <button
            type="button"
            onClick={palette.open}
            aria-label={m.search()}
            data-tour="search"
            className="flex min-h-10 items-center gap-2.5 rounded-[12px] px-3 text-sm text-muted transition-colors hover:bg-sunken/70 hover:text-ink xl:pr-2 beside:pr-3"
          >
            <Search className="size-4" aria-hidden />
            <span className="hidden whitespace-nowrap xl:inline beside:hidden">{m.search()}</span>
            <span className="hidden items-center gap-0.5 xl:flex beside:hidden" aria-hidden>
              <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          <NoticeBell className="grid size-10 place-items-center rounded-[12px] text-muted transition-colors hover:bg-sunken/70 hover:text-ink" />
          <Hint label={m.settings()} side="bottom">
            <Link
              to="/settings"
              aria-label={m.settings()}
              data-tour="nav-settings"
              className={cn(
                'grid size-10 place-items-center rounded-[12px] transition-colors hover:bg-sunken/70',
                inSettings ? 'bg-surface text-ink shadow-xs' : 'text-muted',
              )}
            >
              <Settings className="size-[18px]" aria-hidden />
            </Link>
          </Hint>
        </div>
      </div>

      {/* スマホ：親指の届く下のタブ。家系図の側は真ん中に検索、どちらの側も右の端に、反対の側へ移るボタン。 */}
      <nav
        aria-label={m.nav_label()}
        data-side={side}
        className="glass fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 grid grid-cols-7 rounded-[22px] p-1 md:hidden"
        style={{ viewTransitionName: 'app-nav' }}
      >
        {tabs.map((tab, index) => (
          <MobileTab
            key={tab.to}
            to={tab.to}
            tour={tab.tour}
            icon={tab.icon}
            label={(tab.short ?? tab.label)()}
            name={tab.label()}
            current={active === tab.to}
            side={side}
            dot={tab.to === '/plaza' && unread > 0}
            className={side === 'family' && index === 3 ? 'order-2' : index > 2 ? 'order-1' : ''}
          />
        ))}
        {side === 'family' && (
          <button
            type="button"
            onClick={palette.open}
            aria-label={m.search()}
            data-tour="search"
            className="order-1 flex flex-col items-center justify-center gap-0.5 py-1.5 text-muted"
          >
            <span className="grid size-9 place-items-center rounded-full bg-ink text-paper shadow-soft">
              <Search className="size-[18px]" aria-hidden />
            </span>
          </button>
        )}
        <MobileTab
          to="/settings"
          tour="nav-settings"
          icon={<Settings />}
          label={m.nav_settings_short()}
          name={m.settings()}
          current={inSettings}
          side={side}
          className="order-3"
        />
        <Link
          to={cross.to}
          search={{}}
          aria-label={cross.label()}
          data-tour="nav-switch"
          data-inviting={inviting || undefined}
          className="nav-switch relative order-4 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[16px] bg-accent-soft py-1.5 text-[min(0.6875rem,2.9vw)] text-accent active:scale-[0.96] [&_svg]:size-5"
        >
          <span className="relative" aria-hidden>
            {sideIcon[other]}
            {dotOnSwitch && <UnreadDot className="-right-1 -top-0.5" />}
          </span>
          <span className="whitespace-nowrap font-medium">{cross.short()}</span>
          <span
            className="absolute -left-0.5 top-1/2 h-7 w-px -translate-x-px -translate-y-1/2 bg-line"
            aria-hidden
          />
        </Link>
      </nav>
    </>
  );
}

function UnreadDot({ className }: { className: string }) {
  return (
    <span
      className={cn(
        'absolute size-2 rounded-full bg-danger ring-2 ring-[var(--color-surface)]',
        className,
      )}
      data-testid="notice-dot"
    />
  );
}

function MobileTab({
  to,
  tour,
  icon,
  label,
  name,
  current,
  side,
  dot,
  className,
}: {
  to: string;
  tour: string;
  icon: ReactNode;
  label: string;
  /** 読み上げの名前。短い名前にしたときも、ちゃんと伝わるように。 */
  name: string;
  current: boolean;
  side: Side;
  dot?: boolean;
  className?: string;
}) {
  return (
    <Link
      to={to}
      search={{}}
      aria-label={name}
      aria-current={current ? 'page' : undefined}
      data-tour={tour}
      className={cn(
        'relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[16px] py-1.5 text-[min(0.6875rem,2.9vw)] transition-colors [&_svg]:size-5',
        current ? 'text-ink' : 'text-muted',
        className,
      )}
    >
      {current && (
        <motion.span
          layoutId={`nav-mobile-${side}`}
          className="absolute inset-0.5 rounded-[16px] bg-surface shadow-xs dark:bg-raised"
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          aria-hidden
        />
      )}
      <span className={cn('relative', current && 'text-accent')} aria-hidden>
        {icon}
        {dot && <UnreadDot className="-right-1 -top-0.5" />}
      </span>
      <span className="relative whitespace-nowrap font-medium">{label}</span>
    </Link>
  );
}
