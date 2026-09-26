import { type FishRarity, fishingRewards, jstParts, type StatKey } from '@family-tree/plaza';
import { and, count, eq } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { quietly, recordStats, type StatUpdate, syncCollection } from './achievements.js';
import { grantCoins } from './coins.js';

/**
 * 釣った魚の記録（rnakaa/family-tree#33）。釣れたかどうかはサーバーの釣り場（realtime）が決め、
 * ここでは記録して、初めて釣った種類ならコインを払い、実績を数える。
 */

export interface CatchClaim {
  userId: string;
  species: string;
  rarity: FishRarity;
  /** cm */
  length: number;
  /** g */
  weight: number;
  /** 釣った時刻（サーバーの時計）。 */
  at: number;
}

export interface CatchRecord {
  id: string;
  /** 初めて釣った種類か。 */
  first: boolean;
  /** 初めての種類でもらったコイン（1日の上限で削られることがある）。 */
  coins: number;
}

/** 1m 以上は「大物」。 */
const BIG_FISH_CM = 100;

/** 釣った魚を記録する。初めて釣った種類なら、レア度に応じたコインを一度だけ払う。 */
export async function recordCatch(db: Database, claim: CatchClaim): Promise<CatchRecord> {
  const table = schema.plazaCatches;
  const [before] = await db
    .select({ total: count() })
    .from(table)
    .where(and(eq(table.userId, claim.userId), eq(table.species, claim.species)));
  const first = (before?.total ?? 0) === 0;
  const [row] = await db
    .insert(table)
    .values({
      userId: claim.userId,
      species: claim.species,
      rarity: claim.rarity,
      lengthCm: Math.round(claim.length),
      weightG: Math.round(claim.weight),
      caughtAt: new Date(claim.at),
    })
    .returning({ id: table.id });
  let coins = 0;
  if (first) {
    // 初めて釣った種類のコインは、ゲームの1日の上限に数える（#21）。同じ種類で二度は払わない。
    const change = await grantCoins(
      db,
      claim.userId,
      fishingRewards.firstCatch[claim.rarity],
      'fishing',
      {
        key: `fishing:first:${claim.userId}:${claim.species}`,
        ref: claim.species,
        capGroup: 'game',
        now: new Date(claim.at),
      },
    );
    coins = change.delta;
  }
  await quietly(recordFishStats(db, claim).then(() => syncCollection(db, claim.userId)));
  return { id: row!.id, first, coins };
}

/** 釣りの実績（#29）：釣った数・レア度ごと・図鑑・大物・夜と朝まずめ。 */
async function recordFishStats(db: Database, claim: CatchClaim): Promise<void> {
  const { hour } = jstParts(new Date(claim.at));
  const updates: StatUpdate[] = [
    { key: 'fish_caught', add: 1 },
    { key: 'dex', member: claim.species },
  ];
  if (claim.rarity !== 'common') {
    updates.push({ key: `fish_${claim.rarity}` as StatKey, add: 1 });
  }
  if (claim.length >= BIG_FISH_CM) updates.push({ key: 'big_fish', add: 1 });
  if (hour >= 19 || hour < 4) updates.push({ key: 'night_fish', add: 1 });
  if (hour >= 5 && hour < 7) updates.push({ key: 'dawn_fish', add: 1 });
  await recordStats(db, claim.userId, updates);
}

/** 釣った魚を「飾る候補にとっておく」か、はなすか（#37）。本人の魚だけ。 */
export async function keepCatch(
  db: Database,
  userId: string,
  catchId: string,
  keep: boolean,
): Promise<void> {
  await db
    .update(schema.plazaCatches)
    .set({ kept: keep })
    .where(and(eq(schema.plazaCatches.id, catchId), eq(schema.plazaCatches.userId, userId)));
}
