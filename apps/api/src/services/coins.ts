import { type CapGroup, capped, giftDay, nextGiftAt, WALLET_MAX } from '@family-tree/plaza';
import { and, desc, eq, gt, lt, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth.js';
import { type Database, schema, type Transaction } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';
import { economyConfig } from './economy-config.js';
import { publish } from './plaza-events.js';

/**
 * コインの財布と台帳（rnakaa/family-tree#22）。決めごと（上限・値段）は packages/plaza の economy.ts。
 * 残高は plaza_wallets に持ち、すべての出入りを plaza_coin_ledger に1行ずつ残す。
 * 残高と台帳は、いつも1つのトランザクションで書く。
 */

/** 台帳の理由。 */
export type CoinReason =
  | 'daily'
  | 'game'
  /** 釣り（#35）。釣りゲームは作り直しで消した（#61）。前の記録の行だけに残る。 */
  | 'fishing'
  | 'achievement'
  | 'tournament'
  | 'prize'
  | 'purchase'
  /** 噴水のおみくじ（#43）。 */
  | 'omikuji'
  | 'gift'
  | 'refund'
  | 'admin';

export class CoinError extends ApiError {}

/**
 * 1日の区切り。いまはプレゼントと同じ日本時間（#38 で、その人が住んでいる地域の日付にする）。
 */
export const coinDay = giftDay;

export interface CoinChange {
  /** 実際に増えた（減った）量。上限で削られると、頼んだ量より少ない。 */
  delta: number;
  balance: number;
  /** 同じ key で、もう払っていた（今回は何もしていない）。 */
  duplicate: boolean;
}

interface Options {
  /** 同じ報酬を二度払わないための鍵。 */
  key?: string;
  /** 何の報酬か・何を買ったか（部屋のID・品物のIDなど）。 */
  ref?: string;
  /** 相手（対局の相手・プレゼントの相手）。同じ相手との上限を数えるため。 */
  counterparty?: string;
  now?: Date;
}

type Tx = Transaction;

/** 同じ key で、もう書いた行（なければ null）。 */
async function existing(tx: Tx, key: string | undefined) {
  if (!key) return null;
  const [row] = await tx
    .select()
    .from(schema.plazaCoinLedger)
    .where(eq(schema.plazaCoinLedger.idempotencyKey, key))
    .limit(1);
  return row ?? null;
}

/** 財布を（なければ作って）ロックし、いまの残高を返す。同じ人の出入りは、ここで1つずつ順番になる。 */
async function lockWallet(tx: Tx, userId: string): Promise<number> {
  await tx.insert(schema.plazaWallets).values({ userId, balance: 0 }).onConflictDoNothing();
  const [wallet] = await tx
    .select({ balance: schema.plazaWallets.balance })
    .from(schema.plazaWallets)
    .where(eq(schema.plazaWallets.userId, userId))
    .for('update');
  return wallet!.balance;
}

/** 今日、その上限の組でもらった量。 */
async function earnedToday(tx: Tx | Database, userId: string, group: CapGroup, day: string) {
  const [row] = await tx
    .select({ total: sql<number>`coalesce(sum(${schema.plazaCoinLedger.delta}), 0)::int` })
    .from(schema.plazaCoinLedger)
    .where(
      and(
        eq(schema.plazaCoinLedger.userId, userId),
        eq(schema.plazaCoinLedger.day, day),
        eq(schema.plazaCoinLedger.capGroup, group),
        gt(schema.plazaCoinLedger.delta, 0),
      ),
    );
  return row?.total ?? 0;
}

/** 残高が変わったことを、ひろばの本人の画面へ知らせる（書き込みが確定してから呼ぶ）。 */
export async function announceWallet(
  userId: string,
  change: CoinChange,
  reason: CoinReason,
): Promise<void> {
  if (change.delta === 0 || change.duplicate) return;
  await publish({
    kind: 'wallet',
    to: userId,
    balance: change.balance,
    delta: change.delta,
    reason,
  });
}

/** grantCoins の中身。ほかの書き込みと1つのトランザクションにまとめたいときに使う。 */
export async function grantWithin(
  tx: Transaction,
  userId: string,
  amount: number,
  reason: CoinReason,
  options: Options & { capGroup?: CapGroup } = {},
): Promise<CoinChange> {
  const wanted = Math.max(0, Math.floor(amount));
  const now = options.now ?? new Date();
  const day = coinDay(now);
  const group = options.capGroup ?? 'none';
  const balance = await lockWallet(tx, userId);
  const before = await existing(tx, options.key);
  if (before) return { delta: before.delta, balance, duplicate: true };
  let delta = wanted;
  if (group === 'game') {
    // 1日の上限は、オーナーが変えられる（#30）。
    const cap = (await economyConfig()).caps.dailyGame;
    delta = capped(delta, await earnedToday(tx, userId, group, day), cap);
  }
  delta = Math.min(delta, WALLET_MAX - balance);
  const after = balance + delta;
  await tx.insert(schema.plazaCoinLedger).values({
    userId,
    delta,
    reason,
    ref: options.ref ?? null,
    counterparty: options.counterparty ?? null,
    capGroup: group === 'none' ? null : group,
    day,
    idempotencyKey: options.key ?? null,
    balanceAfter: after,
  });
  if (delta !== 0) {
    await tx
      .update(schema.plazaWallets)
      .set({ balance: after, updatedAt: now })
      .where(eq(schema.plazaWallets.userId, userId));
  }
  return { delta, balance: after, duplicate: false };
}

/**
 * コインを入れる。1日の上限（capGroup が game のとき）と財布の上限を超えるぶんは削る。
 * 同じ key では二度払わない。削られて0になっても、台帳には残す（「今日はここまで」がわかるように）。
 */
export async function grantCoins(
  db: Database,
  userId: string,
  amount: number,
  reason: CoinReason,
  options: Options & { capGroup?: CapGroup } = {},
): Promise<CoinChange> {
  const change = await db.transaction((tx) => grantWithin(tx, userId, amount, reason, options));
  await announceWallet(userId, change, reason);
  return change;
}

/** spendCoins の中身。ほかの書き込み（品物を入れるなど）と1つのトランザクションにまとめるときに使う。 */
export async function spendWithin(
  tx: Transaction,
  userId: string,
  amount: number,
  reason: CoinReason,
  options: Options = {},
): Promise<CoinChange> {
  const cost = Math.floor(amount);
  if (cost <= 0) throw new Error('spendCoins: amount must be positive');
  const now = options.now ?? new Date();
  await lockWallet(tx, userId);
  const before = await existing(tx, options.key);
  if (before) {
    const [wallet] = await tx
      .select({ balance: schema.plazaWallets.balance })
      .from(schema.plazaWallets)
      .where(eq(schema.plazaWallets.userId, userId));
    return { delta: before.delta, balance: wallet!.balance, duplicate: true };
  }
  const [wallet] = await tx
    .update(schema.plazaWallets)
    .set({ balance: sql`${schema.plazaWallets.balance} - ${cost}`, updatedAt: now })
    .where(
      and(eq(schema.plazaWallets.userId, userId), sql`${schema.plazaWallets.balance} >= ${cost}`),
    )
    .returning({ balance: schema.plazaWallets.balance });
  if (!wallet) throw new CoinError(409, 'coins_short', errorText.coinsShort);
  await tx.insert(schema.plazaCoinLedger).values({
    userId,
    delta: -cost,
    reason,
    ref: options.ref ?? null,
    counterparty: options.counterparty ?? null,
    capGroup: null,
    day: coinDay(now),
    idempotencyKey: options.key ?? null,
    balanceAfter: wallet.balance,
  });
  return { delta: -cost, balance: wallet.balance, duplicate: false };
}

/**
 * コインを使う。足りなければ 409（coins_short）。
 * 残高は「balance >= 使う量」のときだけ減らすので、同時に押されても二重には使えない。
 */
export async function spendCoins(
  db: Database,
  userId: string,
  amount: number,
  reason: CoinReason,
  options: Options = {},
): Promise<CoinChange> {
  const change = await db.transaction((tx) => spendWithin(tx, userId, amount, reason, options));
  await announceWallet(userId, change, reason);
  return change;
}

export interface WalletSummary {
  balance: number;
  /** 今日ゲームでもらった量と、1日の上限。 */
  today: { earned: number; cap: number };
  /** 次に1日の区切りが変わる時刻。 */
  resetAt: string;
}

export async function walletSummary(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<WalletSummary> {
  const [wallet] = await db
    .select({ balance: schema.plazaWallets.balance })
    .from(schema.plazaWallets)
    .where(eq(schema.plazaWallets.userId, userId));
  return {
    balance: wallet?.balance ?? 0,
    today: {
      earned: await earnedToday(db, userId, 'game', coinDay(now)),
      cap: (await economyConfig(db)).caps.dailyGame,
    },
    resetAt: nextGiftAt(now).toISOString(),
  };
}

export interface CoinEntry {
  id: string;
  delta: number;
  reason: string;
  ref: string | null;
  balanceAfter: number;
  createdAt: string;
}

/** 台帳（新しい順）。cursor は前のページの最後の id。 */
export async function coinHistory(
  db: Database,
  userId: string,
  options: { cursor?: string; limit?: number } = {},
): Promise<{ entries: CoinEntry[]; next: string | null }> {
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 100);
  const rows = await db
    .select()
    .from(schema.plazaCoinLedger)
    .where(
      and(
        eq(schema.plazaCoinLedger.userId, userId),
        options.cursor ? lt(schema.plazaCoinLedger.id, options.cursor) : undefined,
      ),
    )
    .orderBy(desc(schema.plazaCoinLedger.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  return {
    entries: page.map((row) => ({
      id: row.id,
      delta: row.delta,
      reason: row.reason,
      ref: row.ref,
      balanceAfter: row.balanceAfter,
      createdAt: row.createdAt.toISOString(),
    })),
    next: rows.length > limit ? page.at(-1)!.id : null,
  };
}

/** オーナーが手でコインを足す・引く。監査ログに残す。 */
export async function adjustCoins(
  db: Database,
  actor: Pick<AuthUser, 'id' | 'name'>,
  userId: string,
  delta: number,
  note: string,
): Promise<CoinChange> {
  const before = (await walletSummary(db, userId)).balance;
  const ref = note.trim().slice(0, 200) || null;
  const change =
    delta >= 0
      ? await grantCoins(db, userId, delta, 'admin', {
          ref: ref ?? undefined,
          counterparty: actor.id,
        })
      : await spendCoins(db, userId, -delta, 'admin', {
          ref: ref ?? undefined,
          counterparty: actor.id,
        });
  await recordAudit(db, actor, {
    action: 'update',
    entityType: 'plaza_wallet',
    entityId: userId,
    before: { balance: before },
    after: { balance: change.balance, delta: change.delta, note: ref },
  });
  return change;
}
