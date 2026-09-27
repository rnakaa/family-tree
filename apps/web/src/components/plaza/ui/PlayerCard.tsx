import {
  type AchievementTier,
  achievementById,
  avatarColor,
  type DuelGame,
  duelGames,
  type PlayerInfo,
  titleOf,
} from '@family-tree/plaza';
import { useQuery } from '@tanstack/react-query';
import { Gift, Swords, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { duelGameName } from '@/lib/games';
import * as m from '@/paraglide/messages.js';
import { AchievementBadgeIcon } from '../achievements/AchievementIcon';
import { textOf } from './ItemIcon';

/** 称号（`実績のid:段階`）を、画面の言語の文に。 */
function titleText(key: string | null | undefined): string | null {
  if (!key) return null;
  const [id, tier] = key.split(':');
  const text = id && tier ? titleOf(id, tier as AchievementTier) : null;
  return text ? textOf(text) : null;
}

/**
 * ひろばでアバター（またはいまいる人の一覧）を押したときの、その人のカード（#41）。
 * 名前・称号・飾っている実績・自分との成績と、「対決を申し込む」「プレゼントを贈る」。
 */
export function PlayerCard({
  player,
  playing,
  pending,
  onChallenge,
  onGift,
  onClose,
}: {
  player: PlayerInfo;
  /** いま部屋で遊んでいる最中（申し込めない）。 */
  playing: boolean;
  /** この人に申し込んで、返事を待っているところ。 */
  pending: boolean;
  onChallenge: (game: DuelGame) => void;
  onGift: () => void;
  onClose: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const record = useQuery({
    queryKey: ['plaza-versus', player.id],
    queryFn: () => api.versus(player.id),
    staleTime: 0,
  });
  const title = titleText(player.title);
  const played = record.data ? record.data.wins + record.data.losses + record.data.draws : 0;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-24">
      <div
        role="dialog"
        aria-label={player.name}
        data-testid="player-card"
        data-player={player.id}
        className="glass pointer-events-auto relative w-full max-w-sm animate-rise-in rounded-[24px] p-5"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={m.close()}
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-muted hover:bg-sunken"
        >
          <X className="size-4" aria-hidden />
        </button>
        <div className="flex items-center gap-3 pr-8">
          <span
            className="size-10 shrink-0 rounded-full ring-2 ring-[var(--color-surface)]"
            style={{ background: avatarColor(player.avatar) }}
            aria-hidden
          />
          <div className="min-w-0">
            {title && <p className="truncate text-xs text-accent">{title}</p>}
            <p className="serif truncate text-2xl leading-tight text-ink" translate="no">
              {player.name}
            </p>
          </div>
        </div>
        {!!player.badges?.length && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {player.badges.map((badge) => {
              const achievement = achievementById(badge.id);
              if (!achievement) return null;
              return (
                <li
                  key={badge.id}
                  className="flex items-center gap-1 rounded-full bg-sunken/70 py-0.5 pl-1 pr-2 text-xs text-ink"
                >
                  <AchievementBadgeIcon icon={achievement.icon} tier={badge.tier} size={18} />
                  {textOf(achievement.name)}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted" data-testid="player-record">
          {!record.data
            ? '…'
            : played === 0
              ? m.duel_record_none()
              : m.duel_record({
                  wins: record.data.wins,
                  losses: record.data.losses,
                  draws: record.data.draws,
                })}
        </p>
        {choosing ? (
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium text-ink">{m.duel_choose_game()}</p>
            <div className="grid grid-cols-3 gap-2">
              {duelGames.map((game) => (
                <Button
                  key={game}
                  variant="quiet"
                  className="bg-sunken/60"
                  data-testid={`duel-game-${game}`}
                  onClick={() => onChallenge(game)}
                >
                  {duelGameName(game)}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-4 flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={playing || pending}
              data-testid="duel-challenge"
              onClick={() => setChoosing(true)}
            >
              <Swords className="size-4" aria-hidden />
              {m.duel_challenge()}
            </Button>
            <Button variant="quiet" className="flex-1" data-testid="player-gift" onClick={onGift}>
              <Gift className="size-4" aria-hidden />
              {m.gift_button()}
            </Button>
          </div>
        )}
        {(playing || pending) && (
          <p className="mt-2 text-center text-xs text-muted">
            {playing ? m.duel_busy_now() : m.duel_waiting_short()}
          </p>
        )}
      </div>
    </div>
  );
}
