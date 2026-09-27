import { DUEL_ACCEPT_BONUS, type MatchKind, type VersusRecord } from '@family-tree/plaza';
import { and, count, eq, gt, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { recordStats } from './achievements.js';
import { coinDay, grantCoins } from './coins.js';
import { economyConfig } from './economy-config.js';
import { recordTournamentResult } from './tournaments.js';

/**
 * 勝負の記録（rnakaa/family-tree#41）。ふだんの対局・対決・トーナメント（#42）の勝ち負けを残し、
 * 2人のあいだの成績（◯勝◯敗）を数える。
 * 対決なら、勝った人の実績（対決の王者）を数え、申し込みを受けた人に少しだけおまけのコイン（#21）。
 */

const table = schema.plazaMatches;
const ledger = schema.plazaCoinLedger;

/** 対決の申し込みを受けたおまけの、台帳の印。 */
const DUEL_BONUS_REF = 'duel:accept';

export interface MatchResult {
  game: string;
  kind: MatchKind;
  playerIds: string[];
  /** 勝った人（引き分けなら null）。 */
  winnerId: string | null;
  startedAt: Date;
  endedAt: Date;
  tournamentId?: string | null;
  /**
   * 数える勝負か。すぐ終わった対局（投げ出しなど）は記録には残すが、
   * 実績とおまけのコインには数えない（報酬と同じ考え）。
   */
  counted: boolean;
  /** 対決なら、申し込んだ人と、受けた人。 */
  duel?: { challenger: string; accepter: string };
  /** トーナメントの試合なら、トーナメントと、組み合わせの表の試合（#42）。 */
  tournament?: { id: string; match: string };
}

/** 勝負を1つ記録する。対決なら、実績とおまけも。記録の id と、払ったおまけを返す。 */
export async function recordMatch(
  db: Database,
  result: MatchResult,
): Promise<{ id: string; bonus: number }> {
  const [row] = await db
    .insert(table)
    .values({
      game: result.game,
      playerIds: result.playerIds,
      winnerId: result.winnerId,
      kind: result.kind,
      tournamentId: result.tournament?.id ?? result.tournamentId ?? null,
      startedAt: result.startedAt,
      endedAt: result.endedAt,
    })
    .returning({ id: table.id });
  const id = row!.id;
  // トーナメントの試合は、勝った人を表に入れる（引き分けなら、もう一回）。
  if (result.tournament && result.winnerId) {
    await recordTournamentResult(db, {
      tournamentId: result.tournament.id,
      match: result.tournament.match,
      winnerId: result.winnerId,
      matchId: id,
    });
  }
  if (result.kind !== 'duel' || !result.counted) return { id, bonus: 0 };
  if (result.winnerId) await recordStats(db, result.winnerId, [{ key: 'duel_wins', add: 1 }]);
  const bonus = result.duel ? await payAcceptBonus(db, result.duel, id, result.endedAt) : 0;
  return { id, bonus };
}

/** 申し込みを受けた人へのおまけ。同じ相手からは、1日に対局の上限（同じ相手）の回数まで。 */
async function payAcceptBonus(
  db: Database,
  duel: { challenger: string; accepter: string },
  matchId: string,
  now: Date,
): Promise<number> {
  const config = await economyConfig(db);
  const [row] = await db
    .select({ total: count() })
    .from(ledger)
    .where(
      and(
        eq(ledger.userId, duel.accepter),
        eq(ledger.day, coinDay(now)),
        eq(ledger.ref, DUEL_BONUS_REF),
        eq(ledger.counterparty, duel.challenger),
        gt(ledger.delta, 0),
      ),
    );
  if ((row?.total ?? 0) >= config.caps.sameOpponentPerDay) return 0;
  const change = await grantCoins(db, duel.accepter, DUEL_ACCEPT_BONUS, 'game', {
    key: `duel:${matchId}:accept`,
    ref: DUEL_BONUS_REF,
    counterparty: duel.challenger,
    capGroup: 'game',
    now,
  });
  return change.delta;
}

/** 自分と相手の、これまでの成績（自分から見て。どの種類の勝負も数える）。 */
export async function versusRecord(
  db: Database,
  userId: string,
  opponentId: string,
): Promise<VersusRecord> {
  const [row] = await db
    .select({
      wins: sql<number>`count(*) filter (where ${table.winnerId} = ${userId})`.mapWith(Number),
      losses: sql<number>`count(*) filter (where ${table.winnerId} = ${opponentId})`.mapWith(
        Number,
      ),
      draws: sql<number>`count(*) filter (where ${table.winnerId} is null)`.mapWith(Number),
    })
    .from(table)
    .where(sql`${table.playerIds} @> array[${userId}, ${opponentId}]::text[]`);
  return { wins: row?.wins ?? 0, losses: row?.losses ?? 0, draws: row?.draws ?? 0 };
}
