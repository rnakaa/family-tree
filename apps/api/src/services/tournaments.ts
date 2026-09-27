import {
  bestCandidate,
  bracketSize,
  deadlineHours,
  drawBracket,
  GATHERING_WAIT_MS,
  isDuelGame,
  nextSlot,
  roundCount,
  TOURNAMENT_MAX_CANDIDATES,
  TOURNAMENT_MAX_SIZE,
  TOURNAMENT_MIN_SIZE,
  TOURNAMENT_NOTE_MAX,
  TOURNAMENT_RECRUIT_MS,
  type TournamentGame,
  type TournamentInput,
  type TournamentMode,
  type TournamentState,
  type TournamentView,
  tournamentModes,
  tournamentRewards,
} from '@family-tree/plaza';
import type { Locale } from '@family-tree/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  like,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { type Database, schema, type Transaction } from '../db/index.js';
import { env } from '../env.js';
import { ApiError, forbidden, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { logger } from '../logger.js';
import { quietly, recordStats } from './achievements.js';
import { coinDay, grantCoins } from './coins.js';
import { grantItem } from './inventory.js';
import { mailTemplates } from './mail.js';
import { notify } from './notices.js';
import { publish } from './plaza-events.js';
import { enqueue } from './queue.js';
import { siteFamilyName } from './site.js';

/**
 * トーナメント（rnakaa/family-tree#42）。ひろばの掲示板に「トーナメントをやろう」と貼り出し、
 * 参加したい人（票）が決めた人数に届いた瞬間に、1回だけ「開催決定」になる。そのとき、
 * 止めていない全員（参加する人には必ず）にメールを1通ずつ送り、アプリの中にも知らせる。
 * 勝ち抜き戦で、組み合わせはくじ。試合の結果は、勝負の記録（#41）から自動で表に入る。
 */

export class TournamentError extends ApiError {}

const tournaments = schema.plazaTournaments;
const entries = schema.plazaTournamentEntries;
const matches = schema.plazaTournamentMatches;
const users = schema.user;
const ledger = schema.plazaCoinLedger;

/** 1人が同時に貼っておけるのは、これらの状態のうち1つまで。 */
const ACTIVE: TournamentState[] = ['recruiting', 'decided', 'running'];
/** 終わった・取り消した・消えたトーナメントを、掲示板に残しておく日数。 */
const SHOWN_AFTER_MS = 7 * 24 * 60 * 60_000;
/** 候補の日時は、これより先（60日まで）。 */
const CANDIDATE_MIN_MS = 60_000;
const CANDIDATE_MAX_MS = 60 * 24 * 60 * 60_000;
/** 2人とも来たまま期限が来たら、一度だけのばす（みんなで集まる・それぞれ遊ぶ）。 */
const EXTEND_GATHERING_MS = 75 * 60_000;
const EXTEND_DEADLINE_MS = 12 * 60 * 60_000;

type TournamentRow = typeof tournaments.$inferSelect;
type MatchRow = typeof matches.$inferSelect;

/** 開催が決まったメールを積む係（テストで差しかえる）。同じ key は二度積まない。 */
export type MailSink = (
  to: string,
  message: { subject: string; text: string },
  key: string,
) => Promise<void>;

export interface TournamentDeps {
  now?: Date;
  random?: () => number;
  mail?: MailSink;
}

const defaultMail: MailSink = (to, message, key) =>
  enqueue('mail.send', { to, ...message }, { singletonKey: key });

/* 見せる形 ------------------------------------------------------------------- */

/** 名前（なければメールの@の前）。 */
async function namesOf(db: Database | Transaction, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(inArray(users.id, [...new Set(ids)]));
  return new Map(rows.map((row) => [row.id, row.name?.trim() || row.email.split('@')[0] || '?']));
}

async function views(db: Database | Transaction, rows: TournamentRow[]): Promise<TournamentView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [entryRows, matchRows] = await Promise.all([
    db
      .select()
      .from(entries)
      .where(inArray(entries.tournamentId, ids))
      .orderBy(asc(entries.joinedAt)),
    db
      .select()
      .from(matches)
      .where(inArray(matches.tournamentId, ids))
      .orderBy(asc(matches.round), asc(matches.slot)),
  ]);
  const names = await namesOf(db, [
    ...rows.map((row) => row.organizerId),
    ...entryRows.map((row) => row.userId),
    ...rows.flatMap((row) => (row.winnerId ? [row.winnerId] : [])),
  ]);
  const name = (id: string) => names.get(id) ?? '?';
  return rows.map((row) => ({
    id: row.id,
    game: row.game as TournamentGame,
    size: row.size,
    mode: row.mode as TournamentMode,
    roundHours: row.roundHours,
    note: row.note,
    organizer: { id: row.organizerId, name: name(row.organizerId) },
    candidates: row.candidates.map((at) => at.toISOString()),
    state: row.state as TournamentState,
    startsAt: row.startsAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    expiresAt: new Date(row.createdAt.getTime() + TOURNAMENT_RECRUIT_MS).toISOString(),
    entrants: entryRows
      .filter((entry) => entry.tournamentId === row.id)
      .map((entry) => ({ id: entry.userId, name: name(entry.userId), available: entry.available })),
    matches: matchRows
      .filter((match) => match.tournamentId === row.id)
      .map((match) => ({
        id: match.id,
        round: match.round,
        slot: match.slot,
        players: [match.playerA, match.playerB] as [string | null, string | null],
        winner: match.winnerId,
        state: match.state as 'waiting' | 'open' | 'done' | 'bye',
        deadline: match.deadline?.toISOString() ?? null,
        came: match.came,
      })),
    winner: row.winnerId ? { id: row.winnerId, name: name(row.winnerId) } : null,
  }));
}

async function viewOf(db: Database | Transaction, id: string): Promise<TournamentView> {
  const [row] = await db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!row) throw notFound();
  return (await views(db, [row]))[0]!;
}

/* 掲示板 --------------------------------------------------------------------- */

/** 人数が集まらないまま14日たった募集を消す。 */
export async function expireTournaments(db: Database, now: Date): Promise<number> {
  const rows = await db
    .update(tournaments)
    .set({ state: 'expired', finishedAt: now })
    .where(
      and(
        eq(tournaments.state, 'recruiting'),
        lte(tournaments.createdAt, new Date(now.getTime() - TOURNAMENT_RECRUIT_MS)),
      ),
    )
    .returning({ id: tournaments.id });
  if (rows.length > 0) await publish({ kind: 'tournament' });
  return rows.length;
}

/** 掲示板：募集中・開催決定・開催中と、最近終わったもの（新しい順）。 */
export async function listTournaments(
  db: Database,
  deps: TournamentDeps = {},
): Promise<TournamentView[]> {
  const now = deps.now ?? new Date();
  // 画面を開いたときにも進める（ジョブを動かしていない開発の環境でも進むように）。
  await advanceTournaments(db, deps);
  const rows = await db
    .select()
    .from(tournaments)
    .where(
      or(
        inArray(tournaments.state, ACTIVE),
        gte(tournaments.finishedAt, new Date(now.getTime() - SHOWN_AFTER_MS)),
      ),
    )
    .orderBy(desc(tournaments.createdAt))
    .limit(30);
  return views(db, rows);
}

function validate(input: TournamentInput, now: Date): { candidates: Date[]; roundHours: number } {
  if (!isDuelGame(input.game)) throw new TournamentError(422, 'validation', errorText.validation);
  if (
    !Number.isInteger(input.size) ||
    input.size < TOURNAMENT_MIN_SIZE ||
    input.size > TOURNAMENT_MAX_SIZE ||
    !(tournamentModes as readonly string[]).includes(input.mode) ||
    input.note.length > TOURNAMENT_NOTE_MAX
  ) {
    throw new TournamentError(422, 'validation', errorText.validation);
  }
  const candidates = [...new Set(input.candidates)].map((text) => new Date(text));
  if (
    candidates.length === 0 ||
    candidates.length > TOURNAMENT_MAX_CANDIDATES ||
    candidates.some(
      (at) =>
        Number.isNaN(at.getTime()) ||
        at.getTime() < now.getTime() + CANDIDATE_MIN_MS ||
        at.getTime() > now.getTime() + CANDIDATE_MAX_MS,
    )
  ) {
    throw new TournamentError(422, 'tournament_candidates', errorText.tournamentCandidates);
  }
  candidates.sort((a, b) => a.getTime() - b.getTime());
  const roundHours =
    input.mode === 'deadline' && (deadlineHours as readonly number[]).includes(input.roundHours)
      ? input.roundHours
      : 48;
  return { candidates, roundHours };
}

/** 「トーナメントをやろう」と貼り出す。貼った人は、はじめから参加する。 */
export async function createTournament(
  db: Database,
  organizerId: string,
  input: TournamentInput,
  deps: TournamentDeps = {},
): Promise<TournamentView> {
  const now = deps.now ?? new Date();
  await expireTournaments(db, now);
  const { candidates, roundHours } = validate(input, now);
  const id = await db.transaction(async (tx) => {
    // 同じ人が同時に2つ貼らないよう、その人の行を先に押さえる。
    await tx.execute(sql`select id from "user" where id = ${organizerId} for update`);
    const [active] = await tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(and(eq(tournaments.organizerId, organizerId), inArray(tournaments.state, ACTIVE)))
      .limit(1);
    if (active) throw new TournamentError(409, 'tournament_active', errorText.tournamentActive);
    const [row] = await tx
      .insert(tournaments)
      .values({
        game: input.game,
        size: input.size,
        mode: input.mode,
        roundHours,
        note: input.note.trim(),
        organizerId,
        candidates,
        createdAt: now,
      })
      .returning({ id: tournaments.id });
    await tx.insert(entries).values({
      tournamentId: row!.id,
      userId: organizerId,
      available: candidates.map((_, index) => index),
      joinedAt: now,
    });
    return row!.id;
  });
  await publish({ kind: 'tournament' });
  return viewOf(db, id);
}

/** 行を押さえて読む（同じトーナメントへの書きこみを、1つずつにする）。 */
async function lockTournament(tx: Transaction, id: string): Promise<TournamentRow> {
  const [row] = await tx.select().from(tournaments).where(eq(tournaments.id, id)).for('update');
  if (!row) throw notFound();
  return row;
}

/**
 * 「参加したい」（票）。来られる日時の候補を選ぶ（もう参加していれば、選び直す）。
 * 決めた人数に届いたら、その場で1回だけ開催を決め、メールと知らせを出す。
 */
export async function joinTournament(
  db: Database,
  userId: string,
  id: string,
  available: number[],
  deps: TournamentDeps = {},
): Promise<{ tournament: TournamentView; decided: boolean }> {
  const now = deps.now ?? new Date();
  await expireTournaments(db, now);
  const decided = await db.transaction(async (tx) => {
    const row = await lockTournament(tx, id);
    if (row.state !== 'recruiting') {
      throw new TournamentError(409, 'tournament_closed', errorText.tournamentClosed);
    }
    const chosen = [...new Set(available)]
      .filter((index) => Number.isInteger(index) && index >= 0 && index < row.candidates.length)
      .sort((a, b) => a - b);
    await tx
      .insert(entries)
      .values({ tournamentId: id, userId, available: chosen, joinedAt: now })
      .onConflictDoUpdate({
        target: [entries.tournamentId, entries.userId],
        set: { available: chosen },
      });
    const list = await tx
      .select()
      .from(entries)
      .where(eq(entries.tournamentId, id))
      .orderBy(asc(entries.joinedAt));
    if (list.length < row.size) return false;
    await decide(tx, row, list, now, deps.random ?? Math.random);
    return true;
  });
  if (decided) await announceDecided(db, id, deps);
  await publish({ kind: 'tournament' });
  return { tournament: await viewOf(db, id), decided };
}

/** 参加をやめる（募集中だけ。貼った人は、やめずに取り消す）。 */
export async function leaveTournament(
  db: Database,
  userId: string,
  id: string,
): Promise<TournamentView> {
  await db.transaction(async (tx) => {
    const row = await lockTournament(tx, id);
    if (row.state !== 'recruiting') {
      throw new TournamentError(409, 'tournament_closed', errorText.tournamentClosed);
    }
    if (row.organizerId === userId) {
      throw new TournamentError(409, 'tournament_organizer', errorText.tournamentOrganizer);
    }
    await tx.delete(entries).where(and(eq(entries.tournamentId, id), eq(entries.userId, userId)));
  });
  await publish({ kind: 'tournament' });
  return viewOf(db, id);
}

/**
 * 開催を決める：来られる人がいちばん多い候補の日時にし、くじで組み合わせを作る。
 * 不戦勝の人は、はじめから2回戦に入れておく。
 */
async function decide(
  tx: Transaction,
  row: TournamentRow,
  list: (typeof entries.$inferSelect)[],
  now: Date,
  random: () => number,
): Promise<void> {
  const startsAt =
    row.candidates[
      bestCandidate(
        row.candidates.length,
        list.map((e) => e.available),
      )
    ]!;
  const players = list.map((entry) => entry.userId);
  const rounds = roundCount(players.length);
  const size = bracketSize(players.length);
  const slots = new Map<string, typeof matches.$inferInsert>();
  const key = (round: number, slot: number) => `${round}:${slot}`;
  drawBracket(players, random).forEach(([a, b], slot) => {
    const bye = a === null || b === null;
    slots.set(key(1, slot), {
      tournamentId: row.id,
      round: 1,
      slot,
      playerA: a,
      playerB: b,
      state: bye ? 'bye' : 'waiting',
      winnerId: bye ? (a ?? b) : null,
    });
  });
  for (let round = 2; round <= rounds; round++) {
    for (let slot = 0; slot < size / 2 ** round; slot++) {
      slots.set(key(round, slot), { tournamentId: row.id, round, slot, state: 'waiting' });
    }
  }
  for (const match of [...slots.values()]) {
    if (match.state !== 'bye' || !match.winnerId) continue;
    const next = nextSlot({ round: match.round!, slot: match.slot! }, rounds);
    const target = next && slots.get(key(next.round, next.slot));
    if (!target) continue;
    if (next.side === 0) target.playerA = match.winnerId;
    else target.playerB = match.winnerId;
  }
  await tx.insert(matches).values([...slots.values()]);
  await tx
    .update(tournaments)
    .set({ state: 'decided', startsAt, decidedAt: now })
    .where(eq(tournaments.id, row.id));
}

/**
 * 開催決定を知らせる：止められていないアカウントのうち、メールを受け取る人と参加する人に
 * メールを1通ずつ（同じトーナメントでは二度送らない）。アプリの中の知らせは全員に。
 */
async function announceDecided(db: Database, id: string, deps: TournamentDeps): Promise<void> {
  const view = await viewOf(db, id);
  const entrantIds = new Set(view.entrants.map((entrant) => entrant.id));
  const recipients = await db
    .select({
      id: users.id,
      email: users.email,
      locale: users.locale,
      notifyPlaza: users.notifyPlaza,
    })
    .from(users)
    .where(isNull(users.disabledAt));
  const mail = deps.mail ?? defaultMail;
  const url = `${env().APP_URL}/plaza`;
  for (const recipient of recipients) {
    await quietly(
      notify(db, recipient.id, 'tournament', {
        tournamentId: id,
        game: view.game,
        event: 'decided',
        startsAt: view.startsAt,
        winner: null,
      }),
    );
    if (!recipient.notifyPlaza && !entrantIds.has(recipient.id)) continue;
    const locale = recipient.locale as Locale;
    const message = mailTemplates(locale).tournamentDecided(await siteFamilyName(locale, db), {
      game: view.game,
      startsAt: new Date(view.startsAt!),
      mode: view.mode,
      hours: view.roundHours,
      entrants: view.entrants.map((entrant) => entrant.name),
      url,
    });
    try {
      await mail(recipient.email, message, `tournament:${id}:${recipient.id}`);
    } catch (error) {
      logger.error({ err: error, tournament: id }, 'トーナメントのメールを積めませんでした');
    }
  }
}

/* 取り消し・日時の変更 --------------------------------------------------------- */

/** 取り消す：募集中なら貼った人、始まってからはオーナー（とオーナーは、いつでも）。 */
export async function cancelTournament(
  db: Database,
  actor: { id: string; role: string },
  id: string,
  deps: TournamentDeps = {},
): Promise<TournamentView> {
  const now = deps.now ?? new Date();
  const players = await db.transaction(async (tx) => {
    const row = await lockTournament(tx, id);
    if (!ACTIVE.includes(row.state as TournamentState)) {
      throw new TournamentError(409, 'tournament_closed', errorText.tournamentClosed);
    }
    const owner = actor.role === 'owner';
    const organizer = row.organizerId === actor.id && row.state === 'recruiting';
    if (!owner && !organizer) {
      throw new TournamentError(403, 'tournament_cancel', errorText.tournamentCancel);
    }
    await tx
      .update(tournaments)
      .set({ state: 'cancelled', finishedAt: now })
      .where(eq(tournaments.id, id));
    return tx.select({ userId: entries.userId }).from(entries).where(eq(entries.tournamentId, id));
  });
  const view = await viewOf(db, id);
  for (const { userId } of players) {
    if (userId === actor.id) continue;
    await quietly(
      notify(db, userId, 'tournament', {
        tournamentId: id,
        game: view.game,
        event: 'cancelled',
        startsAt: view.startsAt,
        winner: null,
      }),
    );
  }
  await publish({ kind: 'tournament' });
  return view;
}

/** 日時を変える（オーナーだけ。開催が決まって、まだ始まっていないとき）。 */
export async function rescheduleTournament(
  db: Database,
  actor: { id: string; role: string },
  id: string,
  startsAt: Date,
  deps: TournamentDeps = {},
): Promise<TournamentView> {
  const now = deps.now ?? new Date();
  if (actor.role !== 'owner') throw forbidden();
  await db.transaction(async (tx) => {
    const row = await lockTournament(tx, id);
    if (row.state !== 'decided' || startsAt.getTime() < now.getTime() + CANDIDATE_MIN_MS) {
      throw new TournamentError(409, 'tournament_reschedule', errorText.tournamentReschedule);
    }
    await tx.update(tournaments).set({ startsAt }).where(eq(tournaments.id, id));
  });
  const view = await viewOf(db, id);
  for (const entrant of view.entrants) {
    await quietly(
      notify(db, entrant.id, 'tournament', {
        tournamentId: id,
        game: view.game,
        event: 'moved',
        startsAt: view.startsAt,
        winner: null,
      }),
    );
  }
  await publish({ kind: 'tournament' });
  return view;
}

/* 試合の進め方 --------------------------------------------------------------- */

/** 試合を遊べるようにしたとき・勝ち負けがついたときに、あとでする知らせと景品。 */
interface Followups {
  /** 試合が遊べるようになった人。 */
  opened: string[];
  /** 優勝が決まった。 */
  finished: { winner: string; runnerUp: string | null } | null;
}

function waitOf(row: TournamentRow): number {
  return row.mode === 'gathering' ? GATHERING_WAIT_MS : row.roundHours * 60 * 60_000;
}

/** 2人とも決まっている、まだの試合を遊べるようにする。 */
async function openReady(tx: Transaction, row: TournamentRow, now: Date, later: Followups) {
  const waiting = await tx
    .select()
    .from(matches)
    .where(and(eq(matches.tournamentId, row.id), eq(matches.state, 'waiting')));
  for (const match of waiting) {
    if (!match.playerA || !match.playerB) continue;
    await tx
      .update(matches)
      .set({ state: 'open', deadline: new Date(now.getTime() + waitOf(row)) })
      .where(eq(matches.id, match.id));
    later.opened.push(match.playerA, match.playerB);
  }
}

/** 勝った人を決め、次の回戦へ進める。決勝なら優勝。 */
async function settle(
  tx: Transaction,
  row: TournamentRow,
  match: MatchRow,
  winnerId: string,
  now: Date,
  later: Followups,
  matchId: string | null = null,
): Promise<void> {
  await tx
    .update(matches)
    .set({ state: 'done', winnerId, matchId })
    .where(eq(matches.id, match.id));
  const entrantCount = await tx
    .select({ total: count() })
    .from(entries)
    .where(eq(entries.tournamentId, row.id));
  const rounds = roundCount(entrantCount[0]?.total ?? 2);
  const next = nextSlot(match, rounds);
  if (!next) {
    const runnerUp = match.playerA === winnerId ? match.playerB : match.playerA;
    await tx
      .update(tournaments)
      .set({ state: 'finished', winnerId, finishedAt: now })
      .where(eq(tournaments.id, row.id));
    later.finished = { winner: winnerId, runnerUp };
    return;
  }
  await tx
    .update(matches)
    .set(next.side === 0 ? { playerA: winnerId } : { playerB: winnerId })
    .where(
      and(
        eq(matches.tournamentId, row.id),
        eq(matches.round, next.round),
        eq(matches.slot, next.slot),
      ),
    );
  if (row.state === 'running') await openReady(tx, row, now, later);
}

/** 知らせと景品（書きこみのあとで）。 */
async function follow(db: Database, id: string, later: Followups, now: Date): Promise<void> {
  if (later.opened.length === 0 && !later.finished) return;
  const view = await viewOf(db, id);
  for (const userId of new Set(later.opened)) {
    await quietly(
      notify(db, userId, 'tournament', {
        tournamentId: id,
        game: view.game,
        event: 'open',
        startsAt: view.startsAt,
        winner: null,
      }),
    );
  }
  if (later.finished) await award(db, view, later.finished, now);
  await publish({ kind: 'tournament' });
}

/**
 * 優勝・準優勝・ベスト4・参加のコイン（1人が報酬をもらえるのは月2回まで、#21）。
 * 優勝した人には、トロフィーと実績と、みんなの空に花火（#40）。
 */
async function award(
  db: Database,
  view: TournamentView,
  result: { winner: string; runnerUp: string | null },
  now: Date,
): Promise<void> {
  const rounds = roundCount(view.entrants.length);
  const semifinal = new Set(
    view.matches
      .filter((match) => match.round === rounds - 1 && match.state === 'done')
      .flatMap((match) => match.players.filter((id): id is string => !!id && id !== match.winner)),
  );
  // 月の区切りは、コインの1日の区切り（日本時間）と同じ。
  const month = coinDay(now).slice(0, 7);
  for (const entrant of view.entrants) {
    const amount =
      entrant.id === result.winner
        ? tournamentRewards.winner
        : entrant.id === result.runnerUp
          ? tournamentRewards.runnerUp
          : semifinal.has(entrant.id)
            ? tournamentRewards.semifinal
            : tournamentRewards.entry;
    const [paid] = await db
      .select({ total: count() })
      .from(ledger)
      .where(
        and(
          eq(ledger.userId, entrant.id),
          eq(ledger.reason, 'tournament'),
          gt(ledger.delta, 0),
          like(ledger.ref, 'tournament:%'),
          sql`to_char(${ledger.day}, 'YYYY-MM') = ${month}`,
        ),
      );
    if ((paid?.total ?? 0) < tournamentRewards.perMonth) {
      await quietly(
        grantCoins(db, entrant.id, amount, 'tournament', {
          key: `tournament:${view.id}:${entrant.id}`,
          ref: `tournament:${view.id}`,
          capGroup: 'none',
          now,
        }),
      );
    }
    await quietly(
      notify(db, entrant.id, 'tournament', {
        tournamentId: view.id,
        game: view.game,
        event: 'won',
        startsAt: view.startsAt,
        winner: view.winner,
      }),
    );
  }
  await quietly(grantItem(db, result.winner, 'trophy', 'reward', { now }));
  await quietly(
    recordStats(db, result.winner, [
      { key: 'tournament_wins', add: 1 },
      { key: 'tournament_podiums', add: 1 },
    ]),
  );
  if (result.runnerUp) {
    await quietly(recordStats(db, result.runnerUp, [{ key: 'tournament_podiums', add: 1 }]));
  }
  await publish({ kind: 'fireworks', by: view.winner?.name ?? '?', reason: 'tournament' });
}

/**
 * 時間で進める（ジョブで1分ごと、掲示板を開いたときにも）：
 * 始まる時刻になったトーナメントの1回戦を遊べるようにし、期限が来た試合は、来た方の勝ちにする。
 */
export async function advanceTournaments(db: Database, deps: TournamentDeps = {}): Promise<void> {
  const now = deps.now ?? new Date();
  const random = deps.random ?? Math.random;
  await expireTournaments(db, now);
  const due = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(and(eq(tournaments.state, 'decided'), lte(tournaments.startsAt, now)));
  for (const { id } of due) {
    const later: Followups = { opened: [], finished: null };
    await db.transaction(async (tx) => {
      const row = await lockTournament(tx, id);
      if (row.state !== 'decided') return;
      await tx.update(tournaments).set({ state: 'running' }).where(eq(tournaments.id, id));
      await openReady(tx, { ...row, state: 'running' }, now, later);
    });
    await follow(db, id, later, now);
  }
  const overdue = await db
    .select({ id: matches.id, tournamentId: matches.tournamentId })
    .from(matches)
    .where(and(eq(matches.state, 'open'), lte(matches.deadline, now)));
  for (const { id, tournamentId } of overdue) {
    const later: Followups = { opened: [], finished: null };
    await db.transaction(async (tx) => {
      const row = await lockTournament(tx, tournamentId);
      const [match] = await tx.select().from(matches).where(eq(matches.id, id));
      if (match?.state !== 'open' || !match.deadline || match.deadline > now) return;
      if (row.state !== 'running' || !match.playerA || !match.playerB) return;
      const came = [...new Set(match.came)].filter(
        (userId) => userId === match.playerA || userId === match.playerB,
      );
      if (came.length === 2 && !match.extended) {
        // 2人とも来ている（遊んでいる最中かもしれない）。一度だけ、期限をのばす。
        const extra = row.mode === 'gathering' ? EXTEND_GATHERING_MS : EXTEND_DEADLINE_MS;
        await tx
          .update(matches)
          .set({ extended: true, deadline: new Date(match.deadline.getTime() + extra) })
          .where(eq(matches.id, id));
        return;
      }
      // 来た方の勝ち。どちらも来なかった（のばしても決まらなかった）ときは、くじ。
      const winner = came.length === 1 ? came[0]! : random() < 0.5 ? match.playerA : match.playerB;
      await settle(tx, row, match, winner, now, later);
    });
    await follow(db, tournamentId, later, now);
  }
}

/**
 * 試合の部屋へ入る：開催中のトーナメントで、自分の遊べる試合があれば、来たことにして返す。
 * 部屋を作るのは、ひろばの係（hub）。
 */
export async function enterTournamentMatch(
  db: Database,
  userId: string,
  id: string,
  deps: TournamentDeps = {},
): Promise<{ match: string; game: TournamentGame; players: [string, string] } | null> {
  await advanceTournaments(db, deps);
  return db.transaction(async (tx) => {
    const row = await lockTournament(tx, id);
    if (row.state !== 'running') return null;
    const [match] = await tx
      .select()
      .from(matches)
      .where(
        and(
          eq(matches.tournamentId, id),
          eq(matches.state, 'open'),
          or(eq(matches.playerA, userId), eq(matches.playerB, userId)),
        ),
      )
      .limit(1);
    if (!match?.playerA || !match.playerB) return null;
    if (!match.came.includes(userId)) {
      await tx
        .update(matches)
        .set({ came: [...match.came, userId] })
        .where(eq(matches.id, match.id));
    }
    return {
      match: match.id,
      game: row.game as TournamentGame,
      players: [match.playerA, match.playerB],
    };
  });
}

/** 試合の勝ち負けがついた（勝負の記録から、#41）。表に入れて、次の回戦へ進める。 */
export async function recordTournamentResult(
  db: Database,
  result: { tournamentId: string; match: string; winnerId: string; matchId: string | null },
  deps: TournamentDeps = {},
): Promise<void> {
  const now = deps.now ?? new Date();
  const later: Followups = { opened: [], finished: null };
  await db.transaction(async (tx) => {
    const row = await lockTournament(tx, result.tournamentId);
    const [match] = await tx.select().from(matches).where(eq(matches.id, result.match));
    if (match?.state !== 'open' || row.state !== 'running') return;
    if (result.winnerId !== match.playerA && result.winnerId !== match.playerB) return;
    await settle(tx, row, match, result.winnerId, now, later, result.matchId);
  });
  await follow(db, result.tournamentId, later, now);
}
