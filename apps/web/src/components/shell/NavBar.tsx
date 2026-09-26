import { familyNameFor } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { CalendarRange, Flower2, Globe2, Network, Search, Settings } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { NoticeBell } from '@/components/notices/NoticeBell';
import { useNotices } from '@/components/notices/NoticeProvider';
import { Hint, Kbd } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { BrandMark } from './BrandMark';
import { useCommandPalette } from './CommandPalette';

type Destination = '/' | '/timeline' | '/map' | '/plaza' | '/settings';

const tabs: { to: Destination; label: () => string; icon: ReactNode }[] = [
  { to: '/', label: m.nav_tree, icon: <Network /> },
  { to: '/timeline', label: m.nav_timeline, icon: <CalendarRange /> },
  { to: '/map', label: m.nav_map, icon: <Globe2 /> },
  { to: '/plaza', label: m.nav_plaza, icon: <Flower2 /> },
];

function useCurrentPath(): string {
  return useRouterState({ select: (state) => state.location.pathname });
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * 画面の移動。PCは上に浮かぶ小さな棒、スマホは親指の届く下のタブ。
 * どちらも家系図の邪魔をしないよう、すりガラスで浮かせる。
 */
export function NavBar() {
  const path = useCurrentPath();
  const palette = useCommandPalette();
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings, staleTime: 300_000 });
  // 一族の名前をまだ決めていなければ、その言語の既定の名前にする。
  const familyName = settings.data
    ? familyNameFor(settings.data.familyName, getLocale())
    : m.app_name();

  return (
    <>
      {/* PC：左に一族の名前とページ、右に検索と設定。 */}
      <div
        className="pointer-events-none fixed inset-x-3 top-3 z-30 hidden items-start justify-between gap-3 md:flex"
        style={{ viewTransitionName: 'app-nav' }}
      >
        <nav
          aria-label={m.nav_label()}
          className="glass pointer-events-auto flex items-center gap-1 rounded-[18px] p-1.5"
        >
          <Link
            to="/"
            search={{ person: undefined }}
            className="flex min-h-10 items-center gap-2 rounded-[12px] pl-2 pr-3 text-ink"
          >
            <BrandMark className="size-5 text-accent" />
            <span className="serif max-w-[14rem] truncate text-[0.95rem]">{familyName}</span>
          </Link>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          {tabs.map((tab) => {
            const active = tab.to === '/' ? path === '/' : path.startsWith(tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                search={tab.to === '/' ? { person: undefined } : undefined}
                aria-current={active ? 'page' : undefined}
                data-tour={tourName(tab.to)}
                className={cn(
                  'relative flex min-h-10 items-center gap-2 rounded-[12px] px-3.5 text-sm transition-colors [&_svg]:size-4',
                  active ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-desktop-active"
                    className="absolute inset-0 rounded-[12px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08),0_2px_8px_-3px_rgb(0_0_0/0.12)] dark:bg-raised"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    aria-hidden
                  />
                )}
                <span className="relative" aria-hidden>
                  {tab.icon}
                </span>
                <span className="relative font-medium">{tab.label()}</span>
              </Link>
            );
          })}
        </nav>

        <div
          className="glass pointer-events-auto flex items-center gap-1 rounded-[18px] p-1.5 transition-[margin] duration-300 ease-[var(--ease-out-expo)]"
          style={{ marginRight: 'var(--panel-offset, 0px)' }}
        >
          <button
            type="button"
            onClick={palette.open}
            aria-label={m.search()}
            data-tour="search"
            className="flex min-h-10 items-center gap-2.5 rounded-[12px] pl-3 pr-2 text-sm text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
          >
            <Search className="size-4" aria-hidden />
            <span className="hidden lg:inline">{m.search()}</span>
            <span className="hidden items-center gap-0.5 lg:flex" aria-hidden>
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
                path.startsWith('/settings') ? 'bg-surface text-ink shadow-xs' : 'text-muted',
              )}
            >
              <Settings className="size-[18px]" aria-hidden />
            </Link>
          </Hint>
        </div>
      </div>

      {/* スマホ：親指の届く下のタブ。真ん中に検索。 */}
      <nav
        aria-label={m.nav_label()}
        className="glass fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 grid grid-cols-6 rounded-[22px] p-1 md:hidden"
        style={{ viewTransitionName: 'app-nav' }}
      >
        {tabs.slice(0, 2).map((tab) => (
          <MobileTab key={tab.to} tab={tab} path={path} />
        ))}
        <button
          type="button"
          onClick={palette.open}
          aria-label={m.search()}
          data-tour="search"
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 text-muted"
        >
          <span className="grid size-9 place-items-center rounded-full bg-ink text-paper shadow-soft">
            <Search className="size-[18px]" aria-hidden />
          </span>
        </button>
        <MobileTab tab={tabs[2]!} path={path} />
        <MobileTab tab={tabs[3]!} path={path} />
        <MobileTab tab={{ to: '/settings', label: m.settings, icon: <Settings /> }} path={path} />
      </nav>
    </>
  );
}

function MobileTab({
  tab,
  path,
}: {
  tab: { to: Destination; label: () => string; icon: ReactNode };
  path: string;
}) {
  const active = tab.to === '/' ? path === '/' : path.startsWith(tab.to);
  const unread = useNotices().inbox?.unread ?? 0;
  return (
    <Link
      to={tab.to}
      search={tab.to === '/' ? { person: undefined } : undefined}
      aria-current={active ? 'page' : undefined}
      data-tour={tourName(tab.to)}
      className={cn(
        'relative flex flex-col items-center justify-center gap-0.5 rounded-[16px] py-1.5 text-[0.6875rem] transition-colors [&_svg]:size-5',
        active ? 'text-ink' : 'text-muted',
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-mobile-active"
          className="absolute inset-0.5 rounded-[16px] bg-surface shadow-xs dark:bg-raised"
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          aria-hidden
        />
      )}
      <span className={cn('relative', active && 'text-accent')} aria-hidden>
        {tab.icon}
        {tab.to === '/plaza' && unread > 0 && (
          <span
            className="absolute -right-1 -top-0.5 size-2 rounded-full bg-danger ring-2 ring-[var(--color-surface)]"
            data-testid="notice-dot"
          />
        )}
      </span>
      <span className="relative font-medium">{tab.label()}</span>
    </Link>
  );
}

/** 案内ツアー（#18）の目印の名前。PCの上のナビと、スマホの下のナビで同じ名前を付ける。 */
function tourName(to: string): string {
  const names: Record<string, string> = {
    '/': 'nav-tree',
    '/timeline': 'nav-timeline',
    '/map': 'nav-map',
    '/plaza': 'nav-plaza',
    '/settings': 'nav-settings',
  };
  return names[to] ?? '';
}
