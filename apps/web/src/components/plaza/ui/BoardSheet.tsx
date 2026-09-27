import {
  deadlineHours,
  duelGames,
  roundCount,
  TOURNAMENT_MAX_CANDIDATES,
  TOURNAMENT_MAX_SIZE,
  TOURNAMENT_MIN_SIZE,
  TOURNAMENT_NOTE_MAX,
  type TournamentGame,
  type TournamentMode,
  type TournamentView,
} from '@family-tree/plaza';
import type { SessionUser } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Crown, Plus, Swords, Trophy, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { ApiError, api } from '@/lib/api';
import { duelGameName } from '@/lib/games';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { usePlaza } from '../PlazaProvider';

/**
 * 噴水のそばの掲示板（rnakaa/family-tree#42）。「トーナメントをやろう」と貼り出し、
 * 参加したい人が決めた人数に届くと開催が決まる（みんなにメールが届く）。
 * 開催が決まったら組み合わせの表を出し、自分の試合の部屋へ入れる。
 */

const ACTIVE = new Set(['recruiting', 'decided', 'running']);

function when(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** datetime-local の値（この端末の時刻）。 */
function localInput(date: Date): string {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

export function BoardSheet({
  open,
  onOpenChange,
  compact,
  me,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compact: boolean;
  me: SessionUser;
}) {
  const query = useQuery({
    queryKey: ['plaza-tournaments'],
    queryFn: api.tournaments,
    enabled: open,
    refetchInterval: open ? 30_000 : false,
  });
  const [creating, setCreating] = useState(false);
  const tournaments = query.data?.tournaments ?? [];
  const mine = tournaments.some(
    (tournament) => tournament.organizer.id === me.id && ACTIVE.has(tournament.state),
  );
  const groups = [
    {
      key: 'recruiting',
      title: m.board_recruiting(),
      items: tournaments.filter((t) => t.state === 'recruiting'),
    },
    {
      key: 'running',
      title: m.board_running(),
      items: tournaments.filter((t) => t.state === 'decided' || t.state === 'running'),
    },
    {
      key: 'done',
      title: m.board_done(),
      items: tournaments.filter((t) => !ACTIVE.has(t.state)),
    },
  ].filter((group) => group.items.length > 0);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={m.board_name()} compact={compact}>
      <div className="p-5 pt-6" data-testid="board-sheet">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="serif text-2xl text-ink">{m.board_name()}</h2>
          <Button variant="quiet" size="sm" onClick={() => onOpenChange(false)}>
            {m.aquarium_close()}
          </Button>
        </div>
        <p className="text-sm leading-relaxed text-muted">{m.board_lead()}</p>
        {open && (
          <>
            {creating ? (
              <CreateForm onDone={() => setCreating(false)} />
            ) : (
              <div className="mt-4">
                <Button
                  variant="primary"
                  disabled={mine}
                  data-testid="board-create"
                  onClick={() => setCreating(true)}
                >
                  <Plus className="size-4" aria-hidden />
                  {m.board_create()}
                </Button>
                {mine && <p className="mt-1.5 text-xs text-subtle">{m.board_one_each()}</p>}
              </div>
            )}
            {!query.data ? (
              <div className="grid place-items-center py-8">
                <Spinner className="size-5" />
              </div>
            ) : groups.length === 0 ? (
              <p className="mt-5 rounded-[14px] bg-sunken/60 px-3 py-3 text-sm text-muted">
                {m.board_empty()}
              </p>
            ) : (
              groups.map((group) => (
                <section key={group.key} className="mt-5">
                  <h3 className="mb-2 text-xs font-medium text-muted">{group.title}</h3>
                  <div className="flex flex-col gap-3">
                    {group.items.map((tournament) => (
                      <TournamentCard key={tournament.id} tournament={tournament} me={me} />
                    ))}
                  </div>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** 「トーナメントをやろう」：ゲーム・人数・進め方・日時の候補・ひとこと。 */
function CreateForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [game, setGame] = useState<TournamentGame>('chess');
  const [size, setSize] = useState(4);
  const [mode, setMode] = useState<TournamentMode>('gathering');
  const [hours, setHours] = useState<number>(48);
  const [note, setNote] = useState('');
  const [candidates, setCandidates] = useState<string[]>(() => [
    localInput(new Date(Date.now() + 24 * 60 * 60_000)),
  ]);
  const create = useMutation({
    mutationFn: () =>
      api.createTournament({
        game,
        size,
        mode,
        roundHours: hours,
        note: note.trim(),
        candidates: candidates.filter(Boolean).map((value) => new Date(value).toISOString()),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['plaza-tournaments'] });
      onDone();
    },
  });
  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-[18px] bg-sunken/50 p-4"
      data-testid="board-form"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate();
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">{m.board_game()}</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {duelGames.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={game === option}
              data-testid={`board-game-${option}`}
              onClick={() => setGame(option)}
              className={cn(
                'rounded-[12px] px-2 py-2 text-sm transition-colors',
                game === option
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface text-ink hover:bg-raised',
              )}
            >
              {duelGameName(option)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center justify-between gap-2 text-sm text-ink">
        {m.board_size()}
        <select
          value={size}
          data-testid="board-size"
          onChange={(event) => setSize(Number(event.target.value))}
          className="rounded-[10px] bg-surface px-2 py-1.5"
        >
          {Array.from(
            { length: TOURNAMENT_MAX_SIZE - TOURNAMENT_MIN_SIZE + 1 },
            (_, index) => TOURNAMENT_MIN_SIZE + index,
          ).map((count) => (
            <option key={count} value={count}>
              {m.board_people({ count })}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-col gap-1.5 text-sm text-ink">
        <legend className="mb-1 text-xs font-medium text-muted">{m.board_mode()}</legend>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="mode"
            checked={mode === 'gathering'}
            onChange={() => setMode('gathering')}
            className="mt-1"
          />
          {m.board_mode_gathering()}
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <input
            type="radio"
            name="mode"
            checked={mode === 'deadline'}
            onChange={() => setMode('deadline')}
          />
          {m.board_mode_deadline()}
          <select
            value={hours}
            disabled={mode !== 'deadline'}
            onChange={(event) => setHours(Number(event.target.value))}
            className="rounded-[10px] bg-surface px-2 py-1"
          >
            {deadlineHours.map((value) => (
              <option key={value} value={value}>
                {m.board_hours({ hours: value })}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-medium text-muted">{m.board_candidates()}</legend>
        {candidates.map((value, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 候補の番号
          <div key={index} className="flex items-center gap-2">
            <input
              type="datetime-local"
              required
              value={value}
              data-testid="board-candidate"
              onChange={(event) =>
                setCandidates((list) =>
                  list.map((entry, at) => (at === index ? event.target.value : entry)),
                )
              }
              className="min-w-0 flex-1 rounded-[10px] bg-surface px-2 py-1.5 text-sm"
            />
            {candidates.length > 1 && (
              <button
                type="button"
                aria-label={m.board_remove_candidate()}
                onClick={() => setCandidates((list) => list.filter((_, at) => at !== index))}
                className="grid size-8 place-items-center rounded-full text-muted hover:bg-sunken"
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        ))}
        {candidates.length < TOURNAMENT_MAX_CANDIDATES && (
          <Button
            type="button"
            variant="quiet"
            size="sm"
            className="self-start"
            onClick={() =>
              setCandidates((list) => [
                ...list,
                localInput(new Date(Date.now() + (list.length + 1) * 24 * 60 * 60_000)),
              ])
            }
          >
            <Plus className="size-4" aria-hidden />
            {m.board_add_candidate()}
          </Button>
        )}
      </fieldset>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        {m.board_note()}
        <textarea
          value={note}
          maxLength={TOURNAMENT_NOTE_MAX}
          rows={2}
          onChange={(event) => setNote(event.target.value)}
          className="rounded-[10px] bg-surface px-2 py-1.5 text-sm font-normal text-ink"
        />
      </label>
      {create.error && (
        <p className="text-sm text-danger">
          {create.error instanceof ApiError ? create.error.message : m.board_error()}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="quiet" onClick={onDone}>
          {m.cancel()}
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={create.isPending}
          data-testid="board-post"
        >
          {m.board_post()}
        </Button>
      </div>
    </form>
  );
}

/** トーナメント1つ：募集中なら参加、開催が決まったら組み合わせの表と、自分の試合の部屋へ。 */
function TournamentCard({ tournament, me }: { tournament: TournamentView; me: SessionUser }) {
  const queryClient = useQueryClient();
  const { connection, tournamentMiss } = usePlaza();
  const joined = tournament.entrants.find((entrant) => entrant.id === me.id);
  const [available, setAvailable] = useState<number[]>(
    () => joined?.available ?? tournament.candidates.map((_, index) => index),
  );
  const [entering, setEntering] = useState<number | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['plaza-tournaments'] });
  const join = useMutation({
    mutationFn: () => api.joinTournament(tournament.id, available),
    onSuccess: refresh,
  });
  const leave = useMutation({
    mutationFn: () => api.leaveTournament(tournament.id),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelTournament(tournament.id),
    onSuccess: refresh,
  });
  const move = useMutation({
    mutationFn: (value: string) =>
      api.rescheduleTournament(tournament.id, new Date(value).toISOString()),
    onSuccess: () => {
      setMoving(null);
      refresh();
    },
  });
  const isOwner = me.role === 'owner';
  const organizer = tournament.organizer.id === me.id;
  const recruiting = tournament.state === 'recruiting';
  const myMatch = tournament.matches.find(
    (match) => match.state === 'open' && match.players.includes(me.id),
  );
  const missed = entering !== null && tournamentMiss !== null && tournamentMiss > entering;
  const errorOf = [join, leave, cancel, move].find((mutation) => mutation.error)?.error;
  return (
    <article
      className="rounded-[18px] bg-sunken/50 p-4"
      data-testid="tournament-card"
      data-state={tournament.state}
      data-tournament={tournament.id}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <Swords className="size-4 text-accent" aria-hidden />
            {m.board_title({ game: duelGameName(tournament.game), count: tournament.size })}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {m.board_by({ name: tournament.organizer.name })} ·{' '}
            {tournament.mode === 'gathering'
              ? m.board_mode_gathering_short()
              : m.board_mode_deadline_short({ hours: tournament.roundHours })}
          </p>
        </div>
        <span
          className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums text-ink"
          data-testid="tournament-count"
        >
          {m.board_count({ count: tournament.entrants.length, size: tournament.size })}
        </span>
      </header>
      {tournament.note && (
        <p className="mt-2 whitespace-pre-wrap text-sm text-ink" translate="no">
          {tournament.note}
        </p>
      )}
      {tournament.startsAt ? (
        <p
          className="mt-2 flex items-center gap-1.5 text-sm text-ink"
          data-testid="tournament-when"
        >
          <CalendarClock className="size-4 text-accent" aria-hidden />
          {m.board_starts({ when: when(tournament.startsAt) })}
        </p>
      ) : (
        recruiting && (
          <ul className="mt-2 flex flex-col gap-1 text-sm text-ink">
            {tournament.candidates.map((iso, index) => {
              const count = tournament.entrants.filter((entrant) =>
                entrant.available.includes(index),
              ).length;
              return (
                <li key={iso} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={when(iso)}
                    checked={available.includes(index)}
                    onChange={(event) =>
                      setAvailable((list) =>
                        event.target.checked
                          ? [...list, index].sort()
                          : list.filter((entry) => entry !== index),
                      )
                    }
                  />
                  <span className="tabular-nums">{when(iso)}</span>
                  <span className="text-xs text-subtle">{m.board_can_come({ count })}</span>
                </li>
              );
            })}
          </ul>
        )
      )}
      <p className="mt-2 text-xs text-muted" data-testid="tournament-entrants">
        {m.board_entrants({
          names: new Intl.ListFormat(getLocale(), { style: 'short' }).format(
            tournament.entrants.map((entrant) => entrant.name),
          ),
        })}
      </p>
      {tournament.matches.length > 0 && <Bracket tournament={tournament} me={me.id} />}
      {tournament.winner && (
        <p
          className="mt-3 flex items-center gap-1.5 text-sm font-medium text-ink"
          data-testid="tournament-winner"
        >
          <Trophy className="size-4 text-accent" aria-hidden />
          {m.board_winner({ name: tournament.winner.name })}
        </p>
      )}
      {tournament.state === 'cancelled' && (
        <p className="mt-2 text-sm text-muted">{m.board_cancelled()}</p>
      )}
      {tournament.state === 'expired' && (
        <p className="mt-2 text-sm text-muted">{m.board_expired()}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {recruiting && (
          <Button
            size="sm"
            variant={joined ? 'quiet' : 'primary'}
            disabled={join.isPending || available.length === 0}
            data-testid="tournament-join"
            onClick={() => join.mutate()}
          >
            {joined ? m.board_update() : m.board_join()}
          </Button>
        )}
        {recruiting && joined && !organizer && (
          <Button
            size="sm"
            variant="quiet"
            data-testid="tournament-leave"
            onClick={() => leave.mutate()}
          >
            {m.board_leave()}
          </Button>
        )}
        {tournament.state === 'running' && myMatch && (
          <Button
            size="sm"
            variant="primary"
            data-testid="tournament-enter"
            onClick={() => {
              setEntering(Date.now());
              connection.send({ t: 'tournament-enter', id: tournament.id });
            }}
          >
            {m.board_enter()}
          </Button>
        )}
        {((recruiting && organizer) || (isOwner && ACTIVE.has(tournament.state))) && (
          <Button
            size="sm"
            variant="quiet"
            data-testid="tournament-cancel"
            onClick={() => cancel.mutate()}
          >
            {m.board_cancel()}
          </Button>
        )}
        {isOwner && tournament.state === 'decided' && moving === null && (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => setMoving(localInput(new Date(tournament.startsAt!)))}
          >
            {m.board_move()}
          </Button>
        )}
      </div>
      {moving !== null && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="datetime-local"
            value={moving}
            onChange={(event) => setMoving(event.target.value)}
            className="min-w-0 flex-1 rounded-[10px] bg-surface px-2 py-1.5 text-sm"
          />
          <Button size="sm" variant="primary" onClick={() => move.mutate(moving)}>
            {m.board_move_save()}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setMoving(null)}>
            {m.cancel()}
          </Button>
        </div>
      )}
      {tournament.state === 'running' && joined && !myMatch && !tournament.winner && (
        <p className="mt-2 text-xs text-subtle">{m.board_wait_match()}</p>
      )}
      {missed && <p className="mt-2 text-xs text-danger">{m.board_no_match()}</p>}
      {errorOf && (
        <p className="mt-2 text-sm text-danger">
          {errorOf instanceof ApiError ? errorOf.message : m.board_error()}
        </p>
      )}
    </article>
  );
}

/** 組み合わせの表（勝ち上がりの線）。回戦ごとに、左から右へ並べる。 */
function Bracket({ tournament, me }: { tournament: TournamentView; me: string }) {
  const rounds = roundCount(tournament.entrants.length);
  const names = new Map(tournament.entrants.map((entrant) => [entrant.id, entrant.name]));
  const label = (round: number) =>
    round === rounds
      ? m.board_final()
      : round === rounds - 1
        ? m.board_semifinal()
        : m.board_round({ round });
  return (
    <div className="mt-3 overflow-x-auto" data-testid="tournament-bracket">
      <div className="flex min-w-max gap-3">
        {Array.from({ length: rounds }, (_, index) => index + 1).map((round) => (
          <div key={round} className="flex w-36 flex-col justify-around gap-2">
            <p className="text-center text-xs text-muted">{label(round)}</p>
            {tournament.matches
              .filter((match) => match.round === round)
              .map((match) => (
                <div
                  key={match.id}
                  data-testid="bracket-match"
                  data-state={match.state}
                  className={cn(
                    'relative rounded-[10px] bg-surface p-1.5 text-xs shadow-xs',
                    match.state === 'open' && 'ring-2 ring-accent',
                  )}
                >
                  {match.players.map((player, side) => (
                    <p
                      // biome-ignore lint/suspicious/noArrayIndexKey: 上と下の枠
                      key={side}
                      className={cn(
                        'flex items-center gap-1 truncate px-1 py-0.5',
                        player && player === match.winner && 'font-semibold text-ink',
                        player &&
                          match.winner &&
                          player !== match.winner &&
                          'text-subtle line-through',
                        player === me && 'text-accent',
                      )}
                      translate="no"
                    >
                      {player && player === match.winner && (
                        <Crown className="size-3 shrink-0 text-accent" aria-hidden />
                      )}
                      {player
                        ? (names.get(player) ?? '?')
                        : match.state === 'bye'
                          ? m.board_bye()
                          : m.board_tbd()}
                    </p>
                  ))}
                  {match.state === 'open' && match.deadline && (
                    <p className="px-1 text-[0.65rem] text-muted">
                      {m.board_deadline({ when: when(match.deadline) })}
                    </p>
                  )}
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
