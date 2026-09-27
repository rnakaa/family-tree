import {
  drawFortune,
  type Fortune,
  type FortuneResult,
  fortuneLuck,
  isFortune,
  prices,
  scaledPrice,
} from '@family-tree/plaza';
import { and, eq } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { quietly, recordStats, updateRun } from './achievements.js';
import { announceWallet, type CoinChange, coinDay, spendWithin } from './coins.js';
import { economyConfig } from './economy-config.js';

/**
 * 噴水のおみくじ（rnakaa/family-tree#43）。噴水にコインを投げて願いごとをする。
 * 何回でも投げられるが、おみくじが決まるのは、その日（日本時間）の1回目だけ。
 * 2回目からは願いごとだけ（コインは出ていく）。
 */

const table = schema.plazaFortunes;
/** 大吉が続いている回数（実績「大吉」は、いちばん多かった回数で数える）。 */
const DAIKICHI_NOW = 'daikichi_now';

/** 1回の値段（オーナーが変える、特別な品の値段の倍率に合わせる、#30）。 */
export async function omikujiPrice(db: Database): Promise<number> {
  const config = await economyConfig(db);
  return scaledPrice(prices.omikuji, config.priceScale.special);
}

/** 今日のおみくじ（まだ引いていなければ null）。 */
export async function todaysFortune(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<FortuneResult | null> {
  const day = coinDay(now);
  const [row] = await db
    .select()
    .from(table)
    .where(and(eq(table.userId, userId), eq(table.day, day)));
  if (!row || !isFortune(row.fortune)) return null;
  return { fortune: row.fortune, message: row.message, day };
}

/** 今日の、釣りのおまけ（おみくじを引いていなければ0）。 */
export async function todaysLuck(db: Database, userId: string, now = new Date()): Promise<number> {
  const today = await todaysFortune(db, userId, now);
  return today ? fortuneLuck[today.fortune] : 0;
}

export interface Wish {
  /** 今日のおみくじ。 */
  fortune: FortuneResult;
  /** 今日の2回目から（願いごとだけ）。 */
  repeat: boolean;
  price: number;
  balance: number;
}

/**
 * コインを投げる。コインが足りなければ CoinError。
 * 今日の1回目なら、おみくじを引いて残す（同じ日に何度投げても、1回目の結果は変わらない）。
 */
export async function throwCoin(
  db: Database,
  userId: string,
  options: { now?: Date; random?: () => number } = {},
): Promise<Wish> {
  const now = options.now ?? new Date();
  const day = coinDay(now);
  const price = await omikujiPrice(db);
  const { change, drawn } = await db.transaction(async (tx) => {
    const change: CoinChange = await spendWithin(tx, userId, price, 'omikuji', {
      ref: 'omikuji',
      now,
    });
    const draw = drawFortune(options.random);
    const [inserted] = await tx
      .insert(table)
      .values({ userId, day, fortune: draw.fortune, message: draw.message, createdAt: now })
      .onConflictDoNothing()
      .returning({ fortune: table.fortune });
    return { change, drawn: inserted ? draw : null };
  });
  await announceWallet(userId, change, 'omikuji');
  // 実績（#29）：投げた回数と、大吉が続いた回数（おみくじを引いたときだけ数える）。
  await quietly(recordStats(db, userId, [{ key: 'fountain_coins', add: 1 }]));
  if (drawn) {
    const run = await updateRun(db, userId, DAIKICHI_NOW, drawn.fortune === 'daikichi');
    await quietly(recordStats(db, userId, [{ key: 'daikichi_streak', max: run }]));
  }
  const fortune: FortuneResult = drawn
    ? { fortune: drawn.fortune as Fortune, message: drawn.message, day }
    : ((await todaysFortune(db, userId, now)) as FortuneResult);
  return { fortune, repeat: !drawn, price, balance: change.balance };
}
