import {
  type AchievementBadge,
  type AchievementTier,
  achievementById,
  achievements,
  achievementTiers,
  boardGameRewards,
  catalogItem,
  fireworksShow,
  type GoalContext,
  jstParts,
  reachedTiers,
  SHOWCASE_MAX,
  type StatKey,
  seasonOf,
  statKinds,
  tierCoins,
  titleOf,
  wearItem,
} from '@family-tree/plaza';
import { and, eq, gt, inArray, notInArray, sql } from 'drizzle-orm';
import { type Database, type Executor, schema, type Transaction } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { logger } from '../logger.js';
import type { RewardClaim } from '../realtime/games.js';
import { announceWallet, grantWithin } from './coins.js';
import { dailyStatus } from './daily.js';
import { plazaDecor } from './decor.js';
import { ownedItems } from './inventory.js';
import { notify } from './notices.js';
import { giftRecipients } from './wardrobe.js';

/**
 * ひろばの実績（rnakaa/family-tree#29）の係。
 * ひろば・ゲーム・お店などから届いた出来事で「数える物」（plaza_stats）を増やし、
 * 目標に届いた段階を plaza_achievements に書いて、報酬のコインを一度だけ払う。
 * ひろばの細かい出来事（歩いた距離・身ぶりなど）は StatBuffer でまとめてから書く。
 */

/** 数える物を変える1つ（足す・いちばん大きな値にする・種類を1つ集める）。 */
export type StatUpdate =
  | { key: StatKey; add: number }
  | { key: StatKey; max: number }
  | { key: StatKey; member: string };

export interface Unlock {
  id: string;
  tier: AchievementTier;
  /** 実際に入ったコイン（財布の上限で削られると、少ない）。 */
  coins: number;
}

const stats = schema.plazaStats;
const unlockedTable = schema.plazaAchievements;

/** 連勝を数えるための、いまの連勝（実績の表にはない、内側の数）。 */
const STREAK_NOW = 'streak_now';

interface Merged {
  add: number;
  max: number | null;
  members: Set<string>;
}

function merge(updates: StatUpdate[]): Map<StatKey, Merged> {
  const merged = new Map<StatKey, Merged>();
  for (const update of updates) {
    const entry = merged.get(update.key) ?? { add: 0, max: null, members: new Set<string>() };
    if ('add' in update) entry.add += update.add;
    else if ('max' in update) entry.max = Math.max(entry.max ?? 0, update.max);
    else entry.members.add(update.member);
    merged.set(update.key, entry);
  }
  return merged;
}

/**
 * 数える物を書く。変わった（かもしれない）数える物を返す。
 * 足す・いちばん大きな値にする・種類を1つ集める、のどれでも書ける
 * （これまでの記録から数え直すときは、数える物にも「少なくともこの数」として書く）。
 */
async function applyStats(
  tx: Transaction,
  userId: string,
  merged: Map<StatKey, Merged>,
): Promise<StatKey[]> {
  const changed = new Set<StatKey>();
  for (const [key, entry] of merged) {
    const add = Math.floor(entry.add);
    if (add > 0) {
      await tx
        .insert(stats)
        .values({ userId, key, value: add })
        .onConflictDoUpdate({
          target: [stats.userId, stats.key],
          set: { value: sql`${stats.value} + excluded.value`, updatedAt: new Date() },
        });
      changed.add(key);
    }
    if (entry.max !== null && entry.max > 0) {
      const [row] = await tx
        .insert(stats)
        .values({ userId, key, value: Math.floor(entry.max) })
        .onConflictDoUpdate({
          target: [stats.userId, stats.key],
          set: { value: sql`greatest(${stats.value}, excluded.value)`, updatedAt: new Date() },
          setWhere: sql`excluded.value > ${stats.value}`,
        })
        .returning({ key: stats.key });
      if (row) changed.add(key);
    }
    if (entry.members.size > 0) {
      // 集めたもの1つごとの行。もうあるものは数えない。
      const added = await tx
        .insert(stats)
        .values([...entry.members].map((member) => ({ userId, key: `${key}/${member}`, value: 1 })))
        .onConflictDoNothing()
        .returning({ key: stats.key });
      if (added.length > 0) {
        await tx
          .insert(stats)
          .values({ userId, key, value: added.length })
          .onConflictDoUpdate({
            target: [stats.userId, stats.key],
            set: { value: sql`${stats.value} + excluded.value`, updatedAt: new Date() },
          });
        changed.add(key);
      }
    }
  }
  return [...changed];
}

/** 自分をのぞいた家族の人数（贈り物をあげられる人と同じ：生きていて、止められていない）。 */
async function everyoneOf(db: Database, userId: string): Promise<number> {
  return (await giftRecipients(db, userId)).length;
}

/** 数える物が変わったあと、とれた段階を書き、報酬を払う。 */
export async function evaluate(db: Database, userId: string, keys: StatKey[]): Promise<Unlock[]> {
  const relevant = achievements.filter((entry) => keys.includes(entry.stat));
  if (relevant.length === 0) return [];
  const statKeys = [...new Set(relevant.map((entry) => entry.stat))];
  const [values, done] = await Promise.all([
    db
      .select({ key: stats.key, value: stats.value })
      .from(stats)
      .where(and(eq(stats.userId, userId), inArray(stats.key, statKeys))),
    db
      .select({ id: unlockedTable.achievementId, tier: unlockedTable.tier })
      .from(unlockedTable)
      .where(
        and(
          eq(unlockedTable.userId, userId),
          inArray(
            unlockedTable.achievementId,
            relevant.map((entry) => entry.id),
          ),
        ),
      ),
  ]);
  const value = new Map(values.map((row) => [row.key, row.value]));
  const already = new Set(done.map((row) => `${row.id}:${row.tier}`));
  let context: GoalContext | null = null;
  const candidates: { id: string; tier: AchievementTier }[] = [];
  for (const entry of relevant) {
    const needsFamily = entry.capped || entry.steps.some((step) => step.goal === 'everyone');
    if (needsFamily && !context) context = { everyone: await everyoneOf(db, userId) };
    for (const tier of reachedTiers(
      entry,
      value.get(entry.stat) ?? 0,
      context ?? { everyone: 0 },
    )) {
      if (!already.has(`${entry.id}:${tier}`)) candidates.push({ id: entry.id, tier });
    }
  }
  if (candidates.length === 0) return [];
  return unlock(db, userId, candidates);
}

/** 段階をとる。同時に2つの係が同じ段階をとろうとしても、行ができた方だけが払う。 */
async function unlock(
  db: Database,
  userId: string,
  candidates: { id: string; tier: AchievementTier }[],
): Promise<Unlock[]> {
  const unlocked: Unlock[] = [];
  let balance = 0;
  await db.transaction(async (tx) => {
    const rows = await tx
      .insert(unlockedTable)
      .values(
        candidates.map((candidate) => ({
          userId,
          achievementId: candidate.id,
          tier: candidate.tier,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: unlockedTable.achievementId, tier: unlockedTable.tier });
    for (const row of rows) {
      const tier = row.tier as AchievementTier;
      const change = await grantWithin(tx, userId, tierCoins(tier), 'achievement', {
        key: `achievement:${userId}:${row.id}:${tier}`,
        ref: `${row.id}:${tier}`,
      });
      balance = change.balance;
      unlocked.push({ id: row.id, tier, coins: change.delta });
    }
  });
  for (const entry of unlocked) {
    // 受信箱に残し、画面の上にも知らせる（#31）。
    await notify(db, userId, 'achievement', { id: entry.id, tier: entry.tier, coins: entry.coins });
  }
  const total = unlocked.reduce((sum, entry) => sum + entry.coins, 0);
  await announceWallet(userId, { delta: total, balance, duplicate: false }, 'achievement');
  return unlocked;
}

/** 数える物を変え、とれた段階を返す。 */
export async function recordStats(
  db: Database,
  userId: string,
  updates: StatUpdate[],
): Promise<Unlock[]> {
  const merged = merge(updates);
  if (merged.size === 0) return [];
  const changed = await db.transaction((tx) => applyStats(tx, userId, merged));
  return evaluate(db, userId, changed);
}

/**
 * 出来事の本筋（贈る・買うなど）を止めないように、実績は失敗してもログに残すだけにする。
 * HTTP の出来事は待ってから返す（とった知らせが、返事より先に画面へ届く）。
 */
export async function quietly(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    logger.warn({ err: error }, '実績を数えられません');
  }
}

/** ひろばの出来事など、待たずに進めるときに使う。 */
export function track(work: Promise<unknown>): void {
  void quietly(work);
}

/* 持ち物・コインから数えるもの ------------------------------------------------ */

/** これまでにもらったコインの合計（返金とオーナーが足した分はのぞく）。 */
async function lifetimeEarned(db: Executor, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.plazaCoinLedger.delta}), 0)::int` })
    .from(schema.plazaCoinLedger)
    .where(
      and(
        eq(schema.plazaCoinLedger.userId, userId),
        gt(schema.plazaCoinLedger.delta, 0),
        notInArray(schema.plazaCoinLedger.reason, ['refund', 'admin']),
      ),
    );
  return row?.total ?? 0;
}

/**
 * 持っている服・帽子・期間限定の品、スタンプカード、コインを数え直す。
 * アバターの保存・お店での買い物・プレゼントも、これまでの記録から数え直す
 * （実績ができる前のことも数え、同じことを二度は数えない）。
 * 買った・もらった・開けた・スタンプを押したあとと、実績の一覧を開いたときに呼ぶ。
 */
export async function syncCollection(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<Unlock[]> {
  const gifts = schema.plazaGifts;
  const ledger = schema.plazaCoinLedger;
  const [owned, daily, earned, wallet, avatar, spent, sent, received] = await Promise.all([
    ownedItems(db, userId, now),
    dailyStatus(db, userId, now),
    lifetimeEarned(db, userId),
    db
      .select({ balance: schema.plazaWallets.balance })
      .from(schema.plazaWallets)
      .where(eq(schema.plazaWallets.userId, userId)),
    db
      .select({ id: schema.plazaAvatars.userId })
      .from(schema.plazaAvatars)
      .where(eq(schema.plazaAvatars.userId, userId)),
    // お店で買った・買って贈った回数。
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(ledger)
      .where(
        and(
          eq(ledger.userId, userId),
          inArray(ledger.reason, ['purchase', 'gift']),
          sql`${ledger.delta} < 0`,
        ),
      ),
    db.select({ to: gifts.toUserId }).from(gifts).where(eq(gifts.fromUserId, userId)),
    db.selectDistinct({ from: gifts.fromUserId }).from(gifts).where(eq(gifts.toUserId, userId)),
  ]);
  const wear = owned.flatMap((id) => {
    const item = wearItem(id);
    return item ? [item] : [];
  });
  return recordStats(db, userId, [
    { key: 'wear_owned', max: wear.length },
    { key: 'hats_owned', max: wear.filter((item) => item.slot === 'hat').length },
    { key: 'limited_owned', max: owned.filter((id) => catalogItem(id)?.limited).length },
    { key: 'stamp_cards', max: daily.cards },
    { key: 'coins_earned', max: earned },
    { key: 'coins_held', max: wallet[0]?.balance ?? 0 },
    { key: 'avatar_saved', max: avatar.length > 0 ? 1 : 0 },
    { key: 'purchases', max: spent[0]?.count ?? 0 },
    { key: 'gifts_sent', max: sent.length },
    ...[...new Set(sent.map((row) => row.to))].map((id) => ({
      key: 'gift_to' as const,
      member: id,
    })),
    ...received.map((row) => ({ key: 'gift_from' as const, member: row.from })),
  ]);
}

/* 日付・時刻 ----------------------------------------------------------------- */

let birthdayCache: { day: string; users: Promise<Set<string>> } | null = null;

/** 今日（日本時間）が誕生日の、アカウントのある家族。1日ぶん覚えておく。 */
export async function birthdayUsers(db: Database, now: Date): Promise<Set<string>> {
  const { year, month, day } = jstParts(now);
  const key = `${year}-${month}-${day}`;
  if (birthdayCache?.day !== key) {
    const users = plazaDecor(db, now, 'ja').then(
      (decor) =>
        new Set(decor.birthdays.flatMap((person) => (person.userId ? [person.userId] : []))),
    );
    birthdayCache = { day: key, users };
    users.catch(() => {
      if (birthdayCache?.users === users) birthdayCache = null;
    });
  }
  return birthdayCache.users;
}

/**
 * ひろばにいる人の、日付と時刻の実績（季節・元日・誕生日・夜0時台・朝5時台・大みそかの花火）。
 * ひろばにいるあいだ、1分ごとに確かめる。
 */
export async function presenceUpdates(
  db: Database,
  userId: string,
  now: Date,
): Promise<StatUpdate[]> {
  const { month, day, hour } = jstParts(now);
  const updates: StatUpdate[] = [{ key: 'seasons', member: seasonOf(month) }];
  if (month === 1 && day === 1) updates.push({ key: 'new_year', add: 1 });
  // 大みそかの花火（#40）の時間に、ひろばにいた（実績「年越し」）。
  if (fireworksShow(now.getTime(), false).occasion === 'new-year') {
    updates.push({ key: 'nye_fireworks', add: 1 });
  }
  if (hour === 0) updates.push({ key: 'midnight', add: 1 });
  if (hour === 5) updates.push({ key: 'early', add: 1 });
  const birthdays = await birthdayUsers(db, now);
  if (birthdays.has(userId)) updates.push({ key: 'own_birthday', add: 1 });
  if ([...birthdays].some((id) => id !== userId)) updates.push({ key: 'family_birthday', add: 1 });
  return updates;
}

/* 出来事 --------------------------------------------------------------------- */

/** プレゼントを贈った（無料でも、買ってでも）。 */
export async function recordGift(
  db: Database,
  input: { from: string; to: string; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  const birthdays = await birthdayUsers(db, now);
  const updates: StatUpdate[] = [
    { key: 'gifts_sent', add: 1 },
    { key: 'gift_to', member: input.to },
  ];
  if (birthdays.has(input.to)) updates.push({ key: 'birthday_gifts', add: 1 });
  await recordStats(db, input.from, updates);
  await recordStats(db, input.to, [{ key: 'gift_from', member: input.from }]);
}

/** 連勝を数える。勝ったら1つ増やし、それ以外は0に戻す。いまの連勝を返す。 */
async function updateStreak(db: Database, userId: string, won: boolean): Promise<number> {
  return updateRun(db, userId, STREAK_NOW, won);
}

/**
 * 続けて起きた回数を数える（連勝・大吉が続いた回数など）。起きたら1つ増やし、それ以外は0に戻す。
 * いまの回数を返す（いちばん多かった回数は、呼んだ側が max で残す）。
 */
export async function updateRun(
  db: Database,
  userId: string,
  key: string,
  hit: boolean,
): Promise<number> {
  const [row] = await db
    .insert(stats)
    .values({ userId, key, value: hit ? 1 : 0 })
    .onConflictDoUpdate({
      target: [stats.userId, stats.key],
      set: {
        value: hit ? sql`${stats.value} + 1` : sql`0`,
        updatedAt: new Date(),
      },
    })
    .returning({ value: stats.value });
  return row?.value ?? 0;
}

/** 20手以内（勝った側の20手＝2人あわせて40手まで）。 */
const QUICK_WIN_PLY = 40;

/**
 * ゲームが終わった（1人ぶん）。すぐ終わった対局（報酬の出ない対局）は数えない。
 * 実績を稼ぐためだけの対局を、少しでも減らすため。
 */
export async function recordGame(db: Database, claim: RewardClaim): Promise<void> {
  const updates: StatUpdate[] = [];
  if (claim.kind === 'board') {
    if (claim.moves < boardGameRewards[claim.game].minMoves) return;
    const won = claim.result === 'win';
    updates.push({ key: 'games_played', add: 1 }, { key: 'played_with', member: claim.opponentId });
    if (won) {
      updates.push({ key: claim.game === 'chess' ? 'wins_chess' : 'wins_checkers', add: 1 });
      if (claim.flawless) updates.push({ key: 'flawless_wins', add: 1 });
      if (claim.game === 'chess' && claim.moves <= QUICK_WIN_PLY) {
        updates.push({ key: 'quick_wins', add: 1 });
      }
    }
    if (claim.promoted) updates.push({ key: 'promotions', add: 1 });
    updates.push({ key: 'win_streak', max: await updateStreak(db, claim.userId, won) });
  } else {
    if (claim.rounds === 0) return;
    updates.push(
      { key: 'games_played', add: 1 },
      { key: 'trolley_riders', max: claim.riders.length },
      ...claim.riders
        .filter((id) => id !== claim.userId)
        .map((id) => ({ key: 'played_with' as const, member: id })),
    );
    if (claim.goal) updates.push({ key: 'trolley_goals', add: 1 });
    if (claim.correct >= claim.rounds) updates.push({ key: 'trolley_perfect', add: 1 });
  }
  await recordStats(db, claim.userId, updates);
}

/* まとめて書く ---------------------------------------------------------------- */

/**
 * ひろばの細かい出来事（歩いた距離・身ぶり・会った人など）を、人ごとにためて、
 * ときどきまとめて書く。毎回DBに書かないため。歩いた距離の端数は、次に持ち越す。
 */
export class StatBuffer {
  private pending = new Map<string, StatUpdate[]>();
  private remainders = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly write: (userId: string, updates: StatUpdate[]) => Promise<unknown>,
  ) {}

  add(userId: string, updates: StatUpdate[]): void {
    if (updates.length === 0) return;
    const list = this.pending.get(userId) ?? [];
    list.push(...updates);
    this.pending.set(userId, list);
  }

  /** ためたものを書く（userId を渡したら、その人だけ）。 */
  async flush(userId?: string): Promise<void> {
    const users = userId ? [userId] : [...this.pending.keys()];
    await Promise.all(
      users.map(async (id) => {
        const list = this.pending.get(id);
        this.pending.delete(id);
        if (!list?.length) return;
        const updates = this.carry(id, list);
        if (updates.length === 0) return;
        await this.write(id, updates).catch((error: unknown) =>
          logger.warn({ err: error, userId: id }, '実績を数えられません'),
        );
      }),
    );
  }

  /** 足す数の端数（歩いた距離など）は、書かずに次へ持ち越す。 */
  private carry(userId: string, list: StatUpdate[]): StatUpdate[] {
    const out: StatUpdate[] = [];
    const sums = new Map<StatKey, number>();
    for (const update of list) {
      if ('add' in update) sums.set(update.key, (sums.get(update.key) ?? 0) + update.add);
      else out.push(update);
    }
    for (const [key, sum] of sums) {
      const carryKey = `${userId}:${key}`;
      const total = sum + (this.remainders.get(carryKey) ?? 0);
      const whole = Math.floor(total);
      this.remainders.set(carryKey, total - whole);
      if (whole > 0) out.push({ key, add: whole });
    }
    return out;
  }

  start(intervalMs = 10_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.flush(), intervalMs);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.flush();
  }
}

/* 一覧と名札 ------------------------------------------------------------------ */

export interface AchievementStatus {
  /** 自分をのぞいた家族の人数（「全員」の目標）。 */
  everyone: number;
  /** 数える物の、いまの値。 */
  stats: Record<string, number>;
  unlocked: { id: string; tier: AchievementTier; unlockedAt: string }[];
  profile: Profile;
}

export interface Profile {
  badges: AchievementBadge[];
  /** 称号（`実績のid:段階`）。 */
  title: string | null;
}

/** 実績の一覧（進み具合と、とった段階）。開いたときに、持ち物やコインから数えるものを数え直す。 */
export async function achievementStatus(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<AchievementStatus> {
  await syncCollection(db, userId, now).catch((error: unknown) =>
    logger.warn({ err: error }, '実績を数え直せません'),
  );
  const [everyone, rows, unlocked, profile] = await Promise.all([
    everyoneOf(db, userId),
    db
      .select({ key: stats.key, value: stats.value })
      .from(stats)
      .where(and(eq(stats.userId, userId), sql`${stats.key} not like '%/%'`)),
    db
      .select({
        id: unlockedTable.achievementId,
        tier: unlockedTable.tier,
        unlockedAt: unlockedTable.unlockedAt,
      })
      .from(unlockedTable)
      .where(eq(unlockedTable.userId, userId)),
    loadProfile(db, userId),
  ]);
  return {
    everyone,
    stats: Object.fromEntries(
      rows.filter((row) => row.key in statKinds).map((row) => [row.key, row.value]),
    ),
    unlocked: unlocked
      .filter((row) => achievementById(row.id))
      .map((row) => ({
        id: row.id,
        tier: row.tier as AchievementTier,
        unlockedAt: row.unlockedAt.toISOString(),
      })),
    profile,
  };
}

/** とった段階のうち、いちばん上。 */
function highestTiers(rows: { id: string; tier: string }[]): Map<string, AchievementTier> {
  const best = new Map<string, AchievementTier>();
  for (const row of rows) {
    const tier = row.tier as AchievementTier;
    const current = best.get(row.id);
    if (!current || achievementTiers.indexOf(tier) > achievementTiers.indexOf(current)) {
      best.set(row.id, tier);
    }
  }
  return best;
}

/** 名札の飾り（飾る実績は、とった中でいちばん上の段階で出す）。 */
export async function loadProfile(db: Executor, userId: string): Promise<Profile> {
  const [[row], unlocked] = await Promise.all([
    db
      .select({ badges: schema.plazaProfiles.badges, title: schema.plazaProfiles.title })
      .from(schema.plazaProfiles)
      .where(eq(schema.plazaProfiles.userId, userId)),
    db
      .select({ id: unlockedTable.achievementId, tier: unlockedTable.tier })
      .from(unlockedTable)
      .where(eq(unlockedTable.userId, userId)),
  ]);
  const best = highestTiers(unlocked);
  const badges = (row?.badges ?? []).flatMap((id) => {
    const tier = best.get(id);
    return tier ? [{ id, tier }] : [];
  });
  const title =
    row?.title && unlocked.some((entry) => `${entry.id}:${entry.tier}` === row.title)
      ? row.title
      : null;
  return { badges, title };
}

export class ProfileError extends ApiError {}

/** 名札の飾りを変える。とっていない実績・称号は選べない。 */
export async function saveProfile(
  db: Database,
  userId: string,
  input: { badges: string[]; title: string | null },
): Promise<Profile> {
  const badges = [...new Set(input.badges)];
  if (badges.length > SHOWCASE_MAX) {
    throw new ProfileError(422, 'badges_too_many', errorText.badgesTooMany);
  }
  const unlocked = await db
    .select({ id: unlockedTable.achievementId, tier: unlockedTable.tier })
    .from(unlockedTable)
    .where(eq(unlockedTable.userId, userId));
  const best = highestTiers(unlocked);
  if (badges.some((id) => !best.has(id))) {
    throw new ProfileError(422, 'badge_locked', errorText.badgeLocked);
  }
  if (input.title) {
    const [id, tier] = input.title.split(':') as [string, AchievementTier];
    const owned = unlocked.some((entry) => entry.id === id && entry.tier === tier);
    if (!owned || !titleOf(id, tier)) {
      throw new ProfileError(422, 'title_locked', errorText.titleLocked);
    }
  }
  await db
    .insert(schema.plazaProfiles)
    .values({ userId, badges, title: input.title })
    .onConflictDoUpdate({
      target: schema.plazaProfiles.userId,
      set: { badges, title: input.title, updatedAt: new Date() },
    });
  return loadProfile(db, userId);
}
