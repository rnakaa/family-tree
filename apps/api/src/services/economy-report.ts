import { catalogItem, type ItemRarity, itemRarities } from '@family-tree/plaza';
import { and, desc, eq, gt, gte, isNull, or, sql } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { coinDay } from './coins.js';

/**
 * ひろばの経済の様子（rnakaa/family-tree#30）。オーナーと管理者が、コインや品が
 * 出回りすぎていないかを見るためのもの。
 */

/** 最近の大きな出入り（この量より大きいもの）。 */
export const BIG_MOVEMENT = 300;
/** グラフの日数。 */
const DAYS = 30;

export interface EconomyReport {
  circulation: {
    /** 出回っているコインの合計（みんなの財布の合計）。 */
    total: number;
    wallets: number;
    median: number;
    top: { id: string; name: string; balance: number }[];
  };
  /** 1日ごとに入った量と出た量（出どころ・使いみち別）。古い日から。 */
  days: { day: string; in: Record<string, number>; out: Record<string, number> }[];
  /** レア度ごとの、持たれている品の数と、持っている人の数。 */
  rarity: { rarity: ItemRarity; items: number; owners: number }[];
  /** ひろばを使えるアカウントの数（持っている人の割合の分母）。 */
  accounts: number;
  recent: {
    id: string;
    user: { id: string; name: string };
    delta: number;
    reason: string;
    ref: string | null;
    createdAt: string;
  }[];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

/** day から n 日前の日付（YYYY-MM-DD）。 */
function daysBefore(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - n);
  return date.toISOString().slice(0, 10);
}

export async function economyReport(db: Database, now: Date = new Date()): Promise<EconomyReport> {
  const today = coinDay(now);
  const from = daysBefore(today, DAYS - 1);
  const ledger = schema.plazaCoinLedger;
  const [wallets, flows, owned, accounts, recent] = await Promise.all([
    db
      .select({
        id: schema.plazaWallets.userId,
        name: schema.user.name,
        balance: schema.plazaWallets.balance,
      })
      .from(schema.plazaWallets)
      .innerJoin(schema.user, eq(schema.user.id, schema.plazaWallets.userId))
      .orderBy(desc(schema.plazaWallets.balance)),
    db
      .select({
        day: ledger.day,
        reason: ledger.reason,
        in: sql<number>`coalesce(sum(${ledger.delta}) filter (where ${ledger.delta} > 0), 0)::int`,
        out: sql<number>`coalesce(-sum(${ledger.delta}) filter (where ${ledger.delta} < 0), 0)::int`,
      })
      .from(ledger)
      .where(gte(ledger.day, from))
      .groupBy(ledger.day, ledger.reason),
    db
      .select({
        userId: schema.plazaInventory.userId,
        itemId: schema.plazaInventory.itemId,
        quantity: schema.plazaInventory.quantity,
      })
      .from(schema.plazaInventory)
      .where(
        and(
          gt(schema.plazaInventory.quantity, 0),
          or(isNull(schema.plazaInventory.expiresAt), gt(schema.plazaInventory.expiresAt, now)),
        ),
      ),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.user)
      .where(isNull(schema.user.disabledAt)),
    db
      .select({
        id: ledger.id,
        userId: ledger.userId,
        name: schema.user.name,
        delta: ledger.delta,
        reason: ledger.reason,
        ref: ledger.ref,
        createdAt: ledger.createdAt,
      })
      .from(ledger)
      .innerJoin(schema.user, eq(schema.user.id, ledger.userId))
      .where(sql`abs(${ledger.delta}) >= ${BIG_MOVEMENT}`)
      .orderBy(desc(ledger.createdAt))
      .limit(15),
  ]);

  const days = Array.from({ length: DAYS }, (_, index) => ({
    day: daysBefore(today, DAYS - 1 - index),
    in: {} as Record<string, number>,
    out: {} as Record<string, number>,
  }));
  const byDay = new Map(days.map((entry) => [entry.day, entry]));
  for (const row of flows) {
    const entry = byDay.get(row.day);
    if (!entry) continue;
    if (row.in > 0) entry.in[row.reason] = (entry.in[row.reason] ?? 0) + row.in;
    if (row.out > 0) entry.out[row.reason] = (entry.out[row.reason] ?? 0) + row.out;
  }

  const rarity = itemRarities.map((level) => {
    const rows = owned.filter((row) => catalogItem(row.itemId)?.rarity === level);
    return {
      rarity: level,
      items: rows.reduce((sum, row) => sum + row.quantity, 0),
      owners: new Set(rows.map((row) => row.userId)).size,
    };
  });

  return {
    circulation: {
      total: wallets.reduce((sum, row) => sum + row.balance, 0),
      wallets: wallets.length,
      median: median(wallets.map((row) => row.balance)),
      top: wallets.slice(0, 5),
    },
    days,
    rarity,
    accounts: accounts[0]?.total ?? 0,
    recent: recent.map((row) => ({
      id: row.id,
      user: { id: row.userId, name: row.name },
      delta: row.delta,
      reason: row.reason,
      ref: row.ref,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
