import {
  achievementById,
  flowers,
  type Notice,
  type NoticeKind,
  noticeRules,
} from '@family-tree/plaza';
import { Gift, Mail, Sprout, Swords, Trophy, UserPlus, UserRoundCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { AchievementBadgeIcon, tierLabel } from '@/components/plaza/achievements/AchievementIcon';
import { textOf } from '@/components/plaza/ui/ItemIcon';
import { gameName } from '@/lib/games';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 知らせを押したときに行く場所。 */
export type NoticeTarget =
  | { to: '/plaza' }
  | { to: '/plaza/achievements' }
  | { to: '/plaza/garden' }
  | { to: '/settings'; hash: string }
  | { to: '/plaza/$game/$roomId'; params: { game: string; roomId: string } };

type NoticeOf<K extends NoticeKind> = Extract<Notice, { kind: K }>;

export interface NoticeView<K extends NoticeKind> {
  /** 画面の上の知らせの data-testid。 */
  testId: string;
  icon: (notice: NoticeOf<K>) => ReactNode;
  /** 小さな見出し（なくてよい）。 */
  caption?: (notice: NoticeOf<K>) => string;
  text: (notice: NoticeOf<K>) => string;
  /** 2行目（コインなど）。 */
  detail?: (notice: NoticeOf<K>) => string | null;
  /** 押したときに行く場所と、そのボタンの文。 */
  target: (notice: NoticeOf<K>) => NoticeTarget | null;
  action: () => string;
  /** 画面の上の知らせの「閉じる」の文（なければ「閉じる」）。 */
  dismiss?: () => string;
  /** その場所では画面の上に出さない（受信箱には入る）。 */
  hideOn?: (path: string) => boolean;
  /** 行き先のかわりに、受ける・ことわるで答える知らせ（対決の申し込み、#41）。 */
  answer?: { yes: () => string; no: () => string };
}

const round = 'grid size-10 shrink-0 place-items-center rounded-full';

/**
 * 知らせの種類ごとの、文・絵・行き先（#31）。種類を増やすときは、ここに1つ足す
 * （種類そのものは packages/plaza の notices.ts）。
 */
export const noticeViews: { [K in NoticeKind]: NoticeView<K> } = {
  gift: {
    testId: 'gift-notice',
    icon: () => (
      <span className={`${round} bg-accent-soft text-accent`}>
        <Gift className="size-5" aria-hidden />
      </span>
    ),
    text: (notice) => m.gift_arrived({ name: notice.payload.from.name }),
    target: () => ({ to: '/plaza' }),
    action: m.notice_open_gift,
    // ひろばでは、足元に箱が落ちるので出さない。
    hideOn: (path) => path === '/plaza',
  },
  invite: {
    testId: 'invitation',
    icon: () => (
      <span className={`${round} bg-accent text-on-accent`}>
        <Mail className="size-5" aria-hidden />
      </span>
    ),
    text: (notice) =>
      m.invite_received({
        name: notice.payload.from.name,
        game: gameName(notice.payload.room.game),
      }),
    target: (notice) => ({
      to: '/plaza/$game/$roomId',
      params: { game: notice.payload.room.game, roomId: notice.payload.room.id },
    }),
    action: m.invite_go,
    dismiss: m.invite_later,
  },
  duel: {
    testId: 'duel-notice',
    icon: () => (
      <span className={`${round} bg-accent text-on-accent`}>
        <Swords className="size-5" aria-hidden />
      </span>
    ),
    text: (notice) =>
      m.duel_received({
        name: notice.payload.from.name,
        game: gameName(notice.payload.game),
      }),
    target: () => null,
    action: m.duel_accept,
    answer: { yes: m.duel_accept, no: m.duel_decline },
  },
  tournament: {
    testId: 'tournament-notice',
    icon: () => (
      <span className={`${round} bg-accent-soft text-accent`}>
        <Trophy className="size-5" aria-hidden />
      </span>
    ),
    caption: () => m.tournament_notice_caption(),
    text: (notice) => {
      const { event, game, startsAt, winner } = notice.payload;
      const name = gameName(game);
      const when = startsAt
        ? new Intl.DateTimeFormat(getLocale(), {
            month: 'short',
            day: 'numeric',
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(startsAt))
        : '';
      switch (event) {
        case 'decided':
          return m.tournament_notice_decided({ game: name, when });
        case 'open':
          return m.tournament_notice_open({ game: name });
        case 'won':
          return m.tournament_notice_won({ game: name, name: winner?.name ?? '' });
        case 'moved':
          return m.tournament_notice_moved({ game: name, when });
        case 'cancelled':
          return m.tournament_notice_cancelled({ game: name });
      }
    },
    target: () => ({ to: '/plaza' }),
    action: m.tournament_notice_go,
  },
  garden: {
    testId: 'garden-notice',
    icon: () => (
      <span
        className={`${round} bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300`}
      >
        <Sprout className="size-5" aria-hidden />
      </span>
    ),
    caption: () => m.garden_notice_caption(),
    text: (notice) => {
      const { event, by, person, flower, own } = notice.payload;
      const name = textOf(flowers[flower].name);
      if (event === 'watered') return m.garden_notice_watered({ name: by.name });
      if (event === 'bouquet') return m.garden_notice_bouquet({ name: by.name });
      return own
        ? m.garden_notice_bloomed_own({ flower: name })
        : m.garden_notice_bloomed({ person: person.name, flower: name });
    },
    target: () => ({ to: '/plaza/garden' }),
    action: m.garden_notice_go,
  },
  joined: {
    testId: 'joined-notice',
    icon: () => (
      <span className={`${round} bg-accent-soft text-accent`}>
        <UserPlus className="size-5" aria-hidden />
      </span>
    ),
    caption: () => m.join_notice_caption(),
    text: (notice) => m.join_notice({ name: notice.payload.member.name }),
    target: () => ({ to: '/settings', hash: 'members' }),
    action: m.join_notice_go,
  },
  claimed: {
    testId: 'claimed-notice',
    icon: () => (
      <span className={`${round} bg-accent-soft text-accent`}>
        <UserRoundCheck className="size-5" aria-hidden />
      </span>
    ),
    caption: () => m.self_notice_caption(),
    text: (notice) =>
      m.self_notice({ member: notice.payload.member.name, person: notice.payload.person.name }),
    target: () => ({ to: '/settings', hash: 'members' }),
    action: m.self_notice_go,
  },
  achievement: {
    testId: 'achievement-notice',
    icon: (notice) => {
      const achievement = achievementById(notice.payload.id);
      return achievement ? (
        <AchievementBadgeIcon icon={achievement.icon} tier={notice.payload.tier} size={40} />
      ) : null;
    },
    caption: () => m.achievement_unlocked(),
    text: (notice) => {
      const achievement = achievementById(notice.payload.id);
      const name = achievement ? textOf(achievement.name) : notice.payload.id;
      return `${name}（${tierLabel[notice.payload.tier]()}）`;
    },
    detail: (notice) =>
      notice.payload.coins > 0 ? m.achievement_coins_gain({ count: notice.payload.coins }) : null,
    target: () => ({ to: '/plaza/achievements' }),
    action: m.achievement_view,
  },
};

/** その知らせの見え方（種類で引く）。 */
export function viewOf(notice: Notice): NoticeView<NoticeKind> {
  return noticeViews[notice.kind] as unknown as NoticeView<NoticeKind>;
}

/** いまの画面で、画面の上に出すか。 */
export function shouldToast(notice: Notice, path: string): boolean {
  const rule = noticeRules[notice.kind];
  if (!rule.everywhere && !path.startsWith('/plaza')) return false;
  return !viewOf(notice).hideOn?.(path);
}
