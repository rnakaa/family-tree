import {
  type ChestPrize,
  type FishRarity,
  fishing,
  fishingRewards,
  jstParts,
  type StatKey,
} from '@family-tree/plaza';
import { and, count, eq, max, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { quietly, recordStats, type StatUpdate, syncCollection } from './achievements.js';
import { coinDay, grantCoins } from './coins.js';
import { consumeItem, ItemError, inventory, loadout, ownedItems } from './inventory.js';
import { todaysLuck } from './omikuji.js';
import { openChest } from './rewards.js';

/**
 * 釣った魚の記録（rnakaa/family-tree#33・#34）。釣れたかどうかはサーバーの釣り場（realtime）が決め、
 * ここでは記録して、初めて釣った種類ならコインを払い、実績を数える。
 * はずれ（長靴など）は記録だけ。宝箱は1日1個まで開けられる。
 */

export interface CatchClaim {
  userId: string;
  species: string;
  /** 魚・はずれ・宝箱。 */
  kind: fishing.CatchKind;
  rarity: FishRarity;
  /** cm */
  length: number;
  /** g */
  weight: number;
  /** 釣った時刻（サーバーの時計）。 */
  at: number;
  /** 巻くのを手伝ってくれた人（#36）。 */
  helpers?: string[];
}

export interface CatchRecord {
  id: string;
  /** 初めて釣った種類か。 */
  first: boolean;
  /** 初めての種類でもらったコイン（1日の上限で削られることがある）。 */
  coins: number;
  /** 家族の記録（その種類でいちばん大きい）になった。 */
  record: boolean;
  /** 宝箱の中身（宝箱で、その日まだ開けていなかったときだけ）。 */
  prize: ChestPrize | null;
}

/** 1m 以上は「大物」。 */
const BIG_FISH_CM = 100;

const TREASURE = 'treasure-chest';

/** 釣ったものを記録する。初めて釣った種類なら、レア度に応じたコインを一度だけ払う。 */
export async function recordCatch(db: Database, claim: CatchClaim): Promise<CatchRecord> {
  const table = schema.plazaCatches;
  const [[before], [best]] = await Promise.all([
    db
      .select({ total: count() })
      .from(table)
      .where(and(eq(table.userId, claim.userId), eq(table.species, claim.species))),
    db
      .select({ length: max(table.lengthCm) })
      .from(table)
      .where(eq(table.species, claim.species)),
  ]);
  const first = (before?.total ?? 0) === 0;
  const length = Math.round(claim.length);
  const record = claim.kind === 'fish' && (best?.length == null || length > best.length);
  // 宝箱は、その日まだ開けていなければ開ける（記録より先に数える）。
  const prize =
    claim.kind === 'treasure' && (await treasureLeft(db, claim.userId, new Date(claim.at)))
      ? await openChest(
          db,
          claim.userId,
          `fishing:treasure:${claim.userId}:${coinDay(new Date(claim.at))}`,
          Math.random,
          new Date(claim.at),
          fishingRewards.treasure,
        )
      : null;
  const [row] = await db
    .insert(table)
    .values({
      userId: claim.userId,
      species: claim.species,
      rarity: claim.rarity,
      lengthCm: length,
      weightG: Math.round(claim.weight),
      caughtAt: new Date(claim.at),
    })
    .returning({ id: table.id });
  let coins = 0;
  if (first && claim.kind === 'fish') {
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
  await quietly(recordCatchStats(db, claim).then(() => syncCollection(db, claim.userId)));
  if (claim.kind === 'fish' && claim.helpers?.length) {
    await rewardHelpers(db, row!.id, claim);
  }
  return { id: row!.id, first, coins, record, prize };
}

/**
 * 大物を釣り上げるのを手伝った人（#36）：少しのコイン（ゲームの1日の上限に数える）と、
 * 「力を合わせて」の実績。針にかけた人も「力を合わせて」に数える。
 */
async function rewardHelpers(db: Database, catchId: string, claim: CatchClaim): Promise<void> {
  const helpers = [...new Set(claim.helpers)].filter((id) => id !== claim.userId);
  if (helpers.length === 0) return;
  for (const helperId of helpers) {
    await grantCoins(db, helperId, fishingRewards.helpBonus, 'fishing', {
      key: `fishing:help:${catchId}:${helperId}`,
      ref: claim.species,
      capGroup: 'game',
      now: new Date(claim.at),
    });
  }
  await quietly(
    Promise.all(
      [claim.userId, ...helpers].map((userId) =>
        recordStats(db, userId, [{ key: 'coop_fish', add: 1 }]),
      ),
    ).then(() => undefined),
  );
}

/** ボートで沖に出た（#36）。乗った人みんなの「沖へ」の実績に数える。 */
export async function recordBoat(db: Database, userIds: string[]): Promise<void> {
  await quietly(
    Promise.all(userIds.map((userId) => recordStats(db, userId, [{ key: 'boat', add: 1 }]))).then(
      () => undefined,
    ),
  );
}

/** 今日（日本時間）まだ宝箱を開けられるか。 */
export async function treasureLeft(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const table = schema.plazaCatches;
  const [row] = await db
    .select({ total: count() })
    .from(table)
    .where(
      and(
        eq(table.userId, userId),
        eq(table.species, TREASURE),
        sql`(${table.caughtAt} at time zone 'Asia/Tokyo')::date = (${now.toISOString()}::timestamptz at time zone 'Asia/Tokyo')::date`,
      ),
    );
  return (row?.total ?? 0) < fishingRewards.treasure.perDay;
}

/** 釣りの実績（#29）：釣った数・レア度ごと・図鑑・大物・夜と朝まずめ。長靴は、ひみつの実績に。 */
async function recordCatchStats(db: Database, claim: CatchClaim): Promise<void> {
  if (claim.kind !== 'fish') {
    if (claim.species === 'boot') await recordStats(db, claim.userId, [{ key: 'boots', add: 1 }]);
    return;
  }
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

export interface LoadedTackle {
  tackle: fishing.Tackle;
  /** 付けているエサの品と、残りの数（ただのミミズなら null）。 */
  bait: { itemId: string; count: number } | null;
}

/**
 * その人の釣り道具とエサ（#35）。選んである品（持ち物の場所）のうち、本当に持っている物だけを使う。
 * エサがなければ、ただのミミズ。
 */
export async function loadTackle(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<LoadedTackle> {
  const [choice, owned, items] = await Promise.all([
    loadout(db, userId),
    ownedItems(db, userId, now),
    inventory(db, userId, now),
  ]);
  const has = new Set(owned);
  const pick = (id: string | undefined) => (id && has.has(id) ? id : undefined);
  const baitId = pick(choice.bait);
  const count = baitId ? (items.find((row) => row.itemId === baitId)?.quantity ?? 0) : 0;
  const bait = baitId && count > 0 ? { itemId: baitId, count } : null;
  return {
    tackle: {
      ...fishing.tackleFrom({
        rod: pick(choice.rod),
        line: pick(choice.line),
        sinker: pick(choice.sinker),
        reel: pick(choice.reel),
        bait: bait?.itemId,
      }),
      // 今日のおみくじのおまけ（#43）。
      luck: await todaysLuck(db, userId, now),
    },
    bait,
  };
}

/** エサを1つ使う。もうなければ false（ただのミミズになる）。 */
export async function useBait(db: Database, userId: string, itemId: string): Promise<boolean> {
  try {
    await consumeItem(db, userId, itemId, 1);
    return true;
  } catch (error) {
    if (error instanceof ItemError) return false;
    throw error;
  }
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

export interface DexEntry {
  species: string;
  /** 釣った数。 */
  count: number;
  /** いちばん大きかったもの。 */
  biggest: { length: number; weight: number; at: string };
  /** 初めて釣った日時。 */
  firstAt: string;
}

export interface FamilyRecord {
  species: string;
  length: number;
  weight: number;
  at: string;
  userId: string;
  name: string;
}

export interface Dex {
  /** 自分が釣った種類（はずれ・宝箱も）。 */
  mine: DexEntry[];
  /** 家族の記録（種類ごとに、いちばん大きいものと、釣った人）。 */
  records: FamilyRecord[];
}

/** 図鑑（#34）：自分が釣った種類と、家族の記録。 */
export async function fishingDex(db: Database, userId: string): Promise<Dex> {
  const table = schema.plazaCatches;
  const [mine, biggest, ranked] = await Promise.all([
    db
      .select({
        species: table.species,
        count: count(),
        firstAt: sql<string>`min(${table.caughtAt})`,
      })
      .from(table)
      .where(eq(table.userId, userId))
      .groupBy(table.species),
    // 自分の、種類ごとにいちばん大きい1匹。
    db
      .selectDistinctOn([table.species], {
        species: table.species,
        length: table.lengthCm,
        weight: table.weightG,
        at: table.caughtAt,
      })
      .from(table)
      .where(eq(table.userId, userId))
      .orderBy(table.species, sql`${table.lengthCm} desc`, table.caughtAt),
    // 家族みんなの、種類ごとにいちばん大きい1匹（同じ大きさなら、先に釣った人）。
    db
      .selectDistinctOn([table.species], {
        species: table.species,
        length: table.lengthCm,
        weight: table.weightG,
        at: table.caughtAt,
        userId: table.userId,
        name: schema.user.name,
      })
      .from(table)
      .innerJoin(schema.user, eq(schema.user.id, table.userId))
      .orderBy(table.species, sql`${table.lengthCm} desc`, table.caughtAt),
  ]);
  const top = new Map(biggest.map((row) => [row.species, row]));
  return {
    mine: mine.map((row) => {
      const best = top.get(row.species)!;
      return {
        species: row.species,
        count: row.count,
        biggest: { length: best.length, weight: best.weight, at: best.at.toISOString() },
        firstAt: new Date(row.firstAt).toISOString(),
      };
    }),
    records: ranked.map((row) => ({
      species: row.species,
      length: row.length,
      weight: row.weight,
      at: row.at.toISOString(),
      userId: row.userId,
      name: row.name,
    })),
  };
}
