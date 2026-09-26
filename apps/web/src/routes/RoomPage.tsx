import {
  avatarColor,
  type GameId,
  gameRules,
  isGameId,
  ROOM_ID,
  type RoomError,
  type RoomView,
  roomCapacity,
  soloGame,
} from '@family-tree/plaza';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Check, Crown, Play, Send, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { gameViews } from '@/components/plaza/games/registry';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { detectQuality } from '@/components/plaza/quality';
import { RoomStage } from '@/components/plaza/room/RoomStage';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Badge, Spinner } from '@/components/ui/misc';
import { gameName } from '@/lib/games';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

const INVITE_COOLDOWN_MS = 10_000;

const errorText: Record<RoomError, () => string> = {
  'room-missing': m.room_error_missing,
  'room-full': m.room_error_full,
  'room-busy': m.room_error_busy,
  'too-few': m.room_error_too_few,
  'not-ready': m.room_error_not_ready,
  'not-host': m.room_error_not_host,
};

/** 入れなかったときの知らせ（部屋がない・満員・遊んでいる最中）。 */
const entryErrors: RoomError[] = ['room-missing', 'room-full', 'room-busy'];

/** 部屋の見出しの下の説明（ゲームを足したら、ここにも1行足す）。 */
const roomLead: Record<GameId, () => string> = {
  trolley: m.room_lead_trolley,
  chess: m.room_lead_duel,
  checkers: m.room_lead_duel,
  fishing: m.room_lead_fishing,
};

/** ログイン中の人を選んで招待する。 */
function InvitePanel({ room }: { room: RoomView }) {
  const { online, selfId, connection } = usePlaza();
  const [sent, setSent] = useState<Map<string, number>>(() => new Map());
  const [, tick] = useState(0);
  const candidates = online.filter(
    (user) => user.id !== selfId && !room.members.some((member) => member.id === user.id),
  );
  const full = room.members.length >= roomCapacity(room.game);

  // 「招待しました」を10秒で戻す。
  useEffect(() => {
    if (sent.size === 0) return;
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [sent]);

  return (
    <div>
      <h2 className="mb-2 text-xs font-medium text-muted">{m.room_invite_title()}</h2>
      {full ? (
        <p className="text-sm text-muted">{m.room_full()}</p>
      ) : candidates.length === 0 ? (
        <p className="rounded-[14px] bg-sunken/60 px-3 py-3 text-sm text-muted">
          {m.room_invite_none()}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {candidates.map((user) => {
            const at = sent.get(user.id);
            const waiting = at !== undefined && Date.now() - at < INVITE_COOLDOWN_MS;
            return (
              <li
                key={user.id}
                data-testid="invite-candidate"
                className="flex items-center gap-3 rounded-[14px] px-2 py-1.5 hover:bg-sunken/60"
              >
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ background: avatarColor(user.avatar) }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{user.name}</span>
                  <span className="block truncate text-xs text-subtle">
                    {user.where === 'plaza'
                      ? m.room_where_plaza()
                      : user.where === 'room' && user.game
                        ? m.room_where_room({ game: gameName(user.game) })
                        : m.room_where_away()}
                  </span>
                </span>
                <Button
                  size="xs"
                  variant={waiting ? 'quiet' : 'outline'}
                  disabled={waiting}
                  onClick={() => {
                    connection.send({ t: 'invite', to: [user.id] });
                    setSent((map) => new Map(map).set(user.id, Date.now()));
                  }}
                >
                  {waiting ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    <Send className="size-3.5" aria-hidden />
                  )}
                  {waiting ? m.room_invited() : m.room_invite()}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MemberList({ room, selfId }: { room: RoomView; selfId: string | null }) {
  return (
    <ul className="flex flex-col gap-1" aria-label={m.room_members()}>
      {room.members.map((member) => (
        <li
          key={member.id}
          data-testid="room-member"
          className="flex items-center gap-2 px-1 py-1 text-sm text-ink"
        >
          <span
            className="size-3 shrink-0 rounded-full"
            style={{ background: avatarColor(member.avatar) }}
            aria-hidden
          />
          <span className={cn('truncate', member.away && 'text-subtle')}>{member.name}</span>
          {member.id === room.host && (
            <Crown className="size-3.5 shrink-0 text-amber-500" aria-label={m.room_host()} />
          )}
          {member.id === selfId && (
            <span className="shrink-0 text-xs text-subtle">{m.plaza_you()}</span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {member.away && <Badge tone="outline">{m.room_away()}</Badge>}
            <Badge tone={member.role === 'player' ? 'accent' : 'neutral'}>
              {member.role === 'player' ? m.room_role_player() : m.room_role_spectator()}
            </Badge>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * ゲームの部屋（rnakaa/family-tree#5）。そろうまでは待合で、ホストが始める。
 */
export function RoomPage({ game: gameParam, roomId }: { game: string; roomId: string }) {
  const { connection, status, selfId, room, game, error, setLocation, cover, reveal } = usePlaza();
  const navigate = useNavigate();
  const gameId = isGameId(gameParam) && ROOM_ID.test(roomId) ? gameParam : null;
  const [openedAt] = useState(() => Date.now());
  const [quality] = useState(detectQuality);
  const [failure, setFailure] = useState<RoomError | null>(gameId ? null : 'room-missing');
  const [notice, setNotice] = useState<RoomError | null>(null);
  const here = room && room.id === roomId ? room : null;

  // 部屋に入る（読み込み直し・つなぎ直しでも、同じ部屋に戻る）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 部屋が変わったときだけ
  useEffect(() => {
    if (gameId) setLocation({ kind: 'room', game: gameId, room: roomId });
  }, [gameId, roomId]);

  // 部屋が届いたら（入れなかったら）暗転から明ける。届かなくても長くは待たせない。
  useEffect(() => {
    if (here || failure) reveal();
  }, [here, failure, reveal]);
  useEffect(() => {
    const timer = setTimeout(reveal, 4000);
    return () => clearTimeout(timer);
  }, [reveal]);

  const handled = useRef(openedAt);
  useEffect(() => {
    if (!error || error.at < handled.current) return;
    handled.current = error.at + 1;
    if (entryErrors.includes(error.code) && !here) setFailure(error.code);
    else setNotice(error.code);
  }, [error, here]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const [confirm, confirmDialog] = useConfirm();
  const leave = async () => {
    // 対局の途中で抜けると負けになるので、ひと声かける（1人で遊ぶゲームは、負けにならない）。
    const inGame =
      !!gameId &&
      !soloGame(gameRules[gameId]) &&
      here?.state === 'playing' &&
      here.members.some((member) => member.id === selfId && member.role === 'player') &&
      (game?.state as { status?: string } | undefined)?.status === 'playing';
    if (
      inGame &&
      !(await confirm({ title: m.game_leave_confirm(), confirmLabel: m.room_back(), danger: true }))
    ) {
      return;
    }
    await cover();
    await navigate({ to: '/plaza' });
  };

  const name = gameId ? gameName(gameId) : '';
  const rule = gameId ? gameRules[gameId] : null;
  const players = here?.members.filter((member) => member.role === 'player' && !member.away) ?? [];
  const missing = rule ? Math.max(0, rule.minPlayers - players.length) : 0;
  const isHost = !!here && here.host === selfId;
  const hostName = here?.members.find((member) => member.id === here.host)?.name ?? '';
  const View = gameId ? gameViews[gameId] : undefined;
  const playing = here?.state === 'playing';

  return (
    <div
      className="room-page fixed inset-0 grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(15rem,1fr)_auto] md:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)] md:grid-rows-1"
      data-game={gameId ?? undefined}
      data-room-state={here?.state ?? 'none'}
    >
      <div className="relative min-h-0">
        {here && gameId && playing && View && selfId ? (
          <View
            room={here}
            state={game?.room === here.id ? game.state : null}
            selfId={selfId}
            send={(action) => connection.send({ t: 'game', action })}
          />
        ) : here && gameId ? (
          <RoomStage
            game={gameId}
            members={here.members}
            host={here.host}
            selfId={selfId}
            quality={quality}
          />
        ) : null}

        <button
          type="button"
          onClick={() => void leave()}
          data-testid="room-leave"
          className="glass absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink md:top-[5.25rem]"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {m.room_back()}
        </button>

        {!here && !failure && (
          <div className="absolute inset-0 grid place-items-center">
            <p className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm text-ink">
              <Spinner className="size-4" />
              {status === 'open' ? m.room_entering() : m.plaza_connecting()}
            </p>
          </div>
        )}

        {failure && (
          <div className="absolute inset-0 grid place-items-center px-4">
            <div
              role="alert"
              data-testid="room-failure"
              className="glass w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
            >
              <p className="serif text-xl text-ink">{errorText[failure]()}</p>
              <Button variant="primary" className="mt-4" onClick={() => void leave()}>
                {m.room_back()}
              </Button>
            </div>
          </div>
        )}
      </div>

      <section
        className={cn(
          'scroll-quiet flex max-h-[52dvh] min-h-0 min-w-0 flex-col gap-5 overflow-y-auto border-line bg-surface/90 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur md:max-h-none md:border-l md:pb-6 md:pt-[5.5rem]',
          // スマホで遊んでいるあいだは、盤を広く見せる。
          playing && View && 'hidden md:flex',
        )}
      >
        <header>
          <p className="eyebrow">{m.room_code({ code: roomId })}</p>
          <h1 className="serif mt-1 text-3xl leading-tight text-ink" data-testid="room-title">
            {name}
          </h1>
          {gameId && (
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{roomLead[gameId]()}</p>
          )}
        </header>

        {here && rule && (
          <>
            <div className="rounded-[18px] bg-sunken/60 p-3.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5 text-muted">
                  <Users className="size-4" aria-hidden />
                  {m.room_players({ count: players.length, max: rule.maxPlayers })}
                </span>
                <span
                  className={cn('font-medium', missing === 0 ? 'text-accent' : 'text-muted')}
                  data-testid="room-readiness"
                >
                  {playing
                    ? m.room_playing()
                    : missing === 0
                      ? m.room_ready()
                      : m.room_need({ count: missing })}
                </span>
              </div>
              {!playing &&
                (isHost ? (
                  <Button
                    variant="primary"
                    block
                    className="mt-3"
                    disabled={missing > 0}
                    onClick={() => connection.send({ t: 'room-start' })}
                    data-testid="room-start"
                  >
                    <Play className="size-4" aria-hidden />
                    {m.room_start()}
                  </Button>
                ) : (
                  <p className="mt-3 text-center text-sm text-muted">
                    {m.room_waiting_host({ name: hostName })}
                  </p>
                ))}
              {playing && !View && (
                <p className="mt-3 text-center text-sm text-muted">{m.room_game_soon()}</p>
              )}
              {notice && (
                <p
                  role="status"
                  data-testid="room-notice"
                  className="mt-3 text-center text-sm text-danger"
                >
                  {errorText[notice]()}
                </p>
              )}
            </div>

            <div>
              <h2 className="mb-1 text-xs font-medium text-muted">{m.room_members()}</h2>
              <MemberList room={here} selfId={selfId} />
            </div>

            {/* 1人で遊ぶゲームには、誘えない。 */}
            {!soloGame(rule) && <InvitePanel room={here} />}
          </>
        )}
      </section>
      {confirmDialog}
    </div>
  );
}
