import {
  CalendarRange,
  DoorOpen,
  Fish,
  Flower2,
  Gamepad2,
  Globe2,
  Network,
  TreePalm,
  Trophy,
  UsersRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { Side } from '@/lib/side';
import * as m from '@/paraglide/messages.js';

export interface Destination {
  to:
    | '/'
    | '/timeline'
    | '/map'
    | '/people'
    | '/plaza'
    | '/plaza/games'
    | '/plaza/garden'
    | '/plaza/deep-line'
    | '/plaza/achievements';
  label: () => string;
  /** スマホの下のタブに入る、短い名前。 */
  short?: () => string;
  icon: ReactNode;
  /** 案内ツアー（#18）の目印。PC とスマホのナビで同じ名前を付ける。 */
  tour: string;
}

/** 2つの側の、それぞれの画面。先頭が、その側の入口。ナビ・選ぶ画面・検索が、同じ表を使う。 */
export const destinations: Record<Side, readonly [Destination, ...Destination[]]> = {
  family: [
    { to: '/', label: m.nav_tree, short: m.nav_tree_short, icon: <Network />, tour: 'nav-tree' },
    { to: '/timeline', label: m.nav_timeline, icon: <CalendarRange />, tour: 'nav-timeline' },
    { to: '/map', label: m.nav_map, icon: <Globe2 />, tour: 'nav-map' },
    { to: '/people', label: m.nav_people, icon: <UsersRound />, tour: 'nav-people' },
  ],
  games: [
    { to: '/plaza', label: m.nav_plaza, icon: <TreePalm />, tour: 'nav-plaza' },
    {
      to: '/plaza/games',
      label: m.nav_games_rooms,
      short: m.nav_games_rooms_short,
      icon: <DoorOpen />,
      tour: 'nav-games',
    },
    { to: '/plaza/garden', label: m.nav_garden, icon: <Flower2 />, tour: 'nav-garden' },
    { to: '/plaza/deep-line', label: m.nav_fishing, icon: <Fish />, tour: 'nav-fishing' },
    {
      to: '/plaza/achievements',
      label: m.nav_achievements,
      short: m.nav_achievements_short,
      icon: <Trophy />,
      tour: 'nav-achievements',
    },
  ],
};

export const sideIcon: Record<Side, ReactNode> = { family: <Network />, games: <Gamepad2 /> };

/** いまの画面が、どのタブのものか。部屋の中は「ゲームの部屋」、アバター作りは「ひろば」。 */
export function activeTab(path: string): Destination['to'] | null {
  const at = path.length > 1 ? path.replace(/\/$/, '') : path;
  const all = [...destinations.family, ...destinations.games];
  const exact = all.find((tab) => tab.to === at);
  if (exact) return exact.to;
  if (/^\/plaza\/[^/]+\/[^/]+$/.test(at)) return '/plaza/games';
  return at.startsWith('/plaza/') ? '/plaza' : null;
}
