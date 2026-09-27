import {
  amountIn,
  boardGameReward,
  type ChestPrize,
  catalog,
  catalogItem,
  duplicateRefund,
  type GameReward,
  itemValue,
  petItems,
  pickPrize,
  prizeCoins,
  trolleyReward,
  wearItems,
} from '@family-tree/plaza';
import { and, count, eq, gt, like, or } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import type { RewardClaim } from '../realtime/games.js';
import { coinDay, grantCoins } from './coins.js';
import { economyConfig } from './economy-config.js';
import { grantItem, ownedItems } from './inventory.js';

/**
 * ゲームが終わったときの報酬（rnakaa/family-tree#27）。数字は packages/plaza の economy.ts（#21）。
 * - 対局：勝ち・引き分け・負けでコイン（すぐ終わった対局は0）。報酬が出るのは1日5局、同じ相手とは2局まで
 * - トロッコ：正解1問ごとにコイン、全問正解でおまけ。報酬が出るのは1日5回まで。ゴールしたら宝箱
 * - どれも、ゲームでもらえるのは1日200まで（grantCoins が削る）
 */

const ledger = schema.plazaCoinLedger;

/** 今日、そのゲームで報酬が出た回数（ref の頭で見分ける）。相手を決めれば、その相手とだけ。 */
async function rewardedToday(
  db: Database,
  userId: string,
  day: string,
  games: string[],
  opponentId?: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(ledger)
    .where(
      and(
        eq(ledger.userId, userId),
        eq(ledger.day, day),
        eq(ledger.reason, 'game'),
        gt(ledger.delta, 0),
        or(...games.map((game) => like(ledger.ref, `${game}:%`))),
        opponentId ? eq(ledger.counterparty, opponentId) : undefined,
      ),
    );
  return row?.total ?? 0;
}

/**
 * 宝箱を開ける。コイン・めずらしい・レア・エピックが、決めた確率で出る（economy.ts の prizeOdds）。
 * 服は、そのレア度の（期間限定でない）服のうち、まだ持っていないものから選ぶ。
 * 全部持っていたら、その品の値段の2割のコインに替える（値段のない品は、めやすの値段で）。
 * コインが出たときの額は、宝箱ごとに決める（ふだんはトロッコの宝箱、釣りの宝箱は多め）。
 */
export async function openChest(
  db: Database,
  userId: string,
  key: string,
  random: () => number = Math.random,
  now: Date = new Date(),
  coins: { min: number; max: number } = prizeCoins,
): Promise<ChestPrize> {
  const kind = pickPrize(random);
  if (kind === 'special') {
    // 特別な品（#28）は数を持てるので、いつも1つ入る（コインに替えることはない）。
    const specials = catalog.filter((item) => item.kind === 'special');
    const choice = specials[Math.floor(random() * specials.length)]!;
    await grantItem(db, userId, choice.id, 'reward', { now });
    return { item: choice.id, coins: 0, duplicate: false };
  }
  if (kind === 'coins') {
    const change = await grantCoins(db, userId, amountIn(coins, random), 'prize', {
      key,
      capGroup: 'game',
      now,
    });
    return { item: null, coins: change.delta, duplicate: false };
  }
  // 景品だけのペット（レアのきつね・エピックのドラゴン、#44）も、服と一緒に入っている。
  const pool = [
    ...wearItems.filter((item) => item.rarity === kind && !item.limited),
    ...petItems.filter((item) => item.rarity === kind && item.prizeOnly),
  ];
  const owned = new Set(await ownedItems(db, userId, now));
  const fresh = pool.filter((item) => !owned.has(item.id));
  const from = fresh.length > 0 ? fresh : pool;
  const choice = from[Math.floor(random() * from.length)]!;
  if (fresh.length > 0) {
    await grantItem(db, userId, choice.id, 'reward', { now });
    return { item: choice.id, coins: 0, duplicate: false };
  }
  const value = catalogItem(choice.id)?.price ?? itemValue[kind];
  const change = await grantCoins(db, userId, duplicateRefund(value), 'prize', {
    key,
    ref: choice.id,
    capGroup: 'game',
    now,
  });
  return { item: choice.id, coins: change.delta, duplicate: true };
}

/** ゲームが終わったときの報酬を払い、届いたものを返す。同じ key では二度払わない。 */
export async function claimReward(
  db: Database,
  claim: RewardClaim,
  random: () => number = Math.random,
  now: Date = new Date(),
): Promise<GameReward> {
  const day = coinDay(now);
  // 報酬と1日の回数は、オーナーが変えられる（#30）。
  const config = await economyConfig(db);
  if (claim.kind === 'board') {
    const base = boardGameReward(claim.game, claim.result, claim.moves, config);
    const [played, versus] = await Promise.all([
      rewardedToday(db, claim.userId, day, ['chess', 'checkers']),
      rewardedToday(db, claim.userId, day, ['chess', 'checkers'], claim.opponentId),
    ]);
    const allowed =
      played < config.caps.boardGamesPerDay && versus < config.caps.sameOpponentPerDay;
    const change = await grantCoins(db, claim.userId, allowed ? base : 0, 'game', {
      key: claim.key,
      ref: `${claim.game}:${claim.result}`,
      counterparty: claim.opponentId,
      capGroup: 'game',
      now,
    });
    return { coins: change.delta, capped: base > 0 && change.delta < base, chest: null };
  }

  const runs = await rewardedToday(db, claim.userId, day, ['trolley']);
  const allowed = runs < config.caps.trolleyRunsPerDay;
  const base = trolleyReward(claim.correct, claim.rounds, config);
  const change = await grantCoins(db, claim.userId, allowed ? base : 0, 'game', {
    key: claim.key,
    ref: `trolley:${claim.correct}`,
    capGroup: 'game',
    now,
  });
  // 宝箱も報酬のうち。1日の回数を超えたら開かない。
  const chest =
    claim.goal && allowed
      ? await openChest(db, claim.userId, `${claim.key}:chest`, random, now)
      : null;
  return { coins: change.delta, capped: base > 0 && change.delta < base, chest };
}
