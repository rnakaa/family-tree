import { type GameId, gameIds, gameRules } from '@family-tree/plaza';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Crown,
  Gamepad2,
  Grid2x2,
  type LucideIcon,
  Ship,
  TrainFront,
  UsersRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { PageShell } from '@/components/shell/PageShell';
import { gameName, portalLead } from '@/lib/games';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 絵と色。ここにないゲームは、いつもの絵で出る。 */
const looks: Partial<Record<string, { icon: LucideIcon; hue: number }>> = {
  trolley: { icon: TrainFront, hue: 45 },
  chess: { icon: Crown, hue: 265 },
  checkers: { icon: Grid2x2, hue: 20 },
  subdive: { icon: Ship, hue: 215 },
};

function playersText(game: GameId): string {
  const { minPlayers: min, maxPlayers: max } = gameRules[game];
  if (max === 1) return m.rooms_players_solo();
  return min === max ? m.rooms_players_fixed({ count: max }) : m.rooms_players({ min, max });
}

/** ゲームの部屋の一覧。ひろばを歩かなくても、ここから部屋に入れる。 */
export function GamesPage() {
  const { online, selfId, setLocation, enterRoom, cover, reveal } = usePlaza();
  const navigate = useNavigate();
  const locale = getLocale();
  const [entering, setEntering] = useState<GameId | null>(null);
  const [failed, setFailed] = useState(false);

  // ひろばに立っていないことを、ほかの人に伝える。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => {
    setLocation({ kind: 'away' });
    reveal();
  }, []);

  const enter = async (game: GameId) => {
    if (entering) return;
    setEntering(game);
    setFailed(false);
    await cover();
    try {
      const room = await enterRoom(game);
      await navigate({ to: '/plaza/$game/$roomId', params: { game, roomId: room.id } });
    } catch {
      reveal();
      setFailed(true);
      setEntering(null);
    }
  };

  return (
    <PageShell title={m.rooms_title()} lead={m.rooms_lead()}>
      {failed && (
        <p role="alert" className="mb-4 rounded-button bg-danger/10 px-4 py-3 text-sm text-danger">
          {m.rooms_error()}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 md:gap-4">
        {gameIds.map((game) => {
          const { icon: Icon, hue } = looks[game] ?? { icon: Gamepad2, hue: 150 };
          const here = online.filter((user) => user.game === game && user.id !== selfId);
          const names = here.map((user) => user.name).join(locale === 'ja' ? '・' : ', ');
          return (
            <li key={game}>
              <button
                type="button"
                onClick={() => enter(game)}
                disabled={entering !== null}
                data-game={game}
                data-testid="game-room"
                className="room-card group flex h-full w-full flex-col items-start p-5 text-left md:p-6"
                style={{ '--hue': hue } as React.CSSProperties}
              >
                <Icon className="room-card-mark" strokeWidth={1.1} aria-hidden />
                <span className="serif text-[1.375rem] text-ink md:text-2xl">{gameName(game)}</span>
                <span className="mt-1.5 max-w-[78%] text-sm leading-relaxed text-muted">
                  {portalLead(game)}
                </span>
                {here.length > 0 && (
                  <span className="mt-3 flex items-center gap-2 text-sm text-ink">
                    <span className="flex -space-x-2" aria-hidden>
                      {here.slice(0, 4).map((user) => (
                        <PersonAvatar
                          key={user.id}
                          person={{ id: user.id, given: user.name }}
                          locale={locale}
                          size={26}
                          ring
                        />
                      ))}
                    </span>
                    {m.rooms_playing({ names })}
                  </span>
                )}
                <span className="mt-auto flex w-full items-center justify-between gap-3 pt-6 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <UsersRound className="size-4" aria-hidden />
                    {playersText(game)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-accent">
                    {m.rooms_enter()}
                    <ArrowRight
                      className="size-4 transition-transform duration-300 group-hover:translate-x-1"
                      aria-hidden
                    />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </PageShell>
  );
}
