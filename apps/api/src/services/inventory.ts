import { catalogItem, fitsLoadout, type LoadoutSlot, starterItems } from '@family-tree/plaza';
import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth.js';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';

/**
 * 持ち物（rnakaa/family-tree#24）。品物の表（packages/plaza の catalog）の品を、人ごとに持つ。
 * 服は1着ずつ、花の種のように数を持てる品は数で持つ。期限のある品は、期限が過ぎると持っていないことになる。
 */

/** どうやって手に入れたか。 */
export type ItemSource = 'gift' | 'reward' | 'purchase' | 'admin' | 'refund';

export class ItemError extends ApiError {}

export interface OwnedItem {
  itemId: string;
  quantity: number;
  source: string;
  acquiredAt: string;
  expiresAt: string | null;
}

const table = schema.plazaInventory;

/** 使える持ち物（数が0のもの・期限の切れたものは除く）。最初から持っている服は入らない。 */
export async function inventory(
  db: Executor,
  userId: string,
  now: Date = new Date(),
): Promise<OwnedItem[]> {
  const rows = await db
    .select()
    .from(table)
    .where(
      and(
        eq(table.userId, userId),
        gt(table.quantity, 0),
        or(isNull(table.expiresAt), gt(table.expiresAt, now)),
      ),
    )
    .orderBy(asc(table.acquiredAt));
  return rows.map((row) => ({
    itemId: row.itemId,
    quantity: row.quantity,
    source: row.source,
    acquiredAt: row.acquiredAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  }));
}

/** 持っている品物の id（最初から持っている服も含む）。 */
export async function ownedItems(
  db: Executor,
  userId: string,
  now: Date = new Date(),
): Promise<string[]> {
  const rows = await inventory(db, userId, now);
  return [...new Set([...starterItems, ...rows.map((row) => row.itemId)])];
}

/**
 * 品物を増やす。数を持てる品は quantity だけ足し、そうでない品は1つだけ持つ
 * （もう持っていれば何もしない。数が0になった品・期限の切れた品は、持ち直す）。
 * 表にない品は増やさず false を返す。
 */
export async function grantItem(
  db: Executor,
  userId: string,
  itemId: string,
  source: ItemSource,
  options: { quantity?: number; expiresAt?: Date | null; now?: Date } = {},
): Promise<boolean> {
  const item = catalogItem(itemId);
  if (!item) return false;
  const now = options.now ?? new Date();
  const expiresAt = options.expiresAt ?? null;
  if (item.stackable) {
    const quantity = Math.max(1, Math.floor(options.quantity ?? 1));
    await db
      .insert(table)
      .values({ userId, itemId, quantity, source, acquiredAt: now, expiresAt })
      .onConflictDoUpdate({
        target: [table.userId, table.itemId],
        set: { quantity: sql`${table.quantity} + ${quantity}` },
      });
    return true;
  }
  await db
    .insert(table)
    .values({ userId, itemId, quantity: 1, source, acquiredAt: now, expiresAt })
    .onConflictDoUpdate({
      target: [table.userId, table.itemId],
      set: { quantity: 1, source, acquiredAt: now, expiresAt },
      // もう持っている品は、そのまま（期限の切れた品・なくなった品だけ、持ち直す）。
      // sql の中の日時は、文字にして渡す（Date のままだと、DBのドライバーが受け取れない）。
      setWhere: sql`${table.quantity} = 0 or (${table.expiresAt} is not null and ${table.expiresAt} <= ${now.toISOString()})`,
    });
  return true;
}

/**
 * 数を持てる品を使う（花の種を1つなど）。足りなければ 409（items_short）。残りの数を返す。
 * 「quantity >= 使う数」のときだけ減らすので、同時に使っても数がマイナスにならない。
 */
export async function consumeItem(
  db: Executor,
  userId: string,
  itemId: string,
  quantity = 1,
  now: Date = new Date(),
): Promise<number> {
  const count = Math.max(1, Math.floor(quantity));
  const [row] = await db
    .update(table)
    .set({ quantity: sql`${table.quantity} - ${count}` })
    .where(
      and(
        eq(table.userId, userId),
        eq(table.itemId, itemId),
        sql`${table.quantity} >= ${count}`,
        or(isNull(table.expiresAt), gt(table.expiresAt, now)),
      ),
    )
    .returning({ quantity: table.quantity });
  if (!row) throw new ItemError(409, 'items_short', errorText.itemsShort);
  return row.quantity;
}

/** 品物を減らす（オーナーが手で直すとき）。持っている数より多くは減らさない。残りの数を返す。 */
export async function removeItem(
  db: Executor,
  userId: string,
  itemId: string,
  count: number,
): Promise<number> {
  const [row] = await db
    .update(table)
    .set({ quantity: sql`greatest(0, ${table.quantity} - ${Math.max(0, Math.floor(count))})` })
    .where(and(eq(table.userId, userId), eq(table.itemId, itemId)))
    .returning({ quantity: table.quantity });
  return row?.quantity ?? 0;
}

/**
 * オーナーが1人の品物を足す・引く（#30）。理由と前後の数を監査ログに残す。
 * 数を持てない品（服など）は、足すと1つ、引くとなくなる。
 */
export async function adjustItems(
  db: Database,
  actor: Pick<AuthUser, 'id' | 'name'>,
  userId: string,
  itemId: string,
  delta: number,
  note: string,
): Promise<{ quantity: number }> {
  const item = catalogItem(itemId);
  if (!item || delta === 0 || !Number.isInteger(delta)) {
    throw new ItemError(422, 'item_adjust', errorText.itemAdjust);
  }
  const countOf = async () =>
    (await inventory(db, userId)).find((row) => row.itemId === itemId)?.quantity ?? 0;
  const before = await countOf();
  if (delta > 0) {
    await grantItem(db, userId, itemId, 'admin', { quantity: item.stackable ? delta : 1 });
  } else {
    await removeItem(db, userId, itemId, item.stackable ? -delta : before);
  }
  const after = await countOf();
  await recordAudit(db, actor, {
    action: 'update',
    entityType: 'plaza_inventory',
    entityId: `${userId}:${itemId}`,
    before: { quantity: before },
    after: { quantity: after, note: note.trim().slice(0, 200) || null },
  });
  return { quantity: after };
}

/** 身につけている物・使う物（場所ごとに1つ）。 */
export async function loadout(
  db: Executor,
  userId: string,
): Promise<Partial<Record<LoadoutSlot, string>>> {
  const rows = await db
    .select({ slot: schema.plazaLoadout.slot, itemId: schema.plazaLoadout.itemId })
    .from(schema.plazaLoadout)
    .where(eq(schema.plazaLoadout.userId, userId));
  return Object.fromEntries(rows.map((row) => [row.slot, row.itemId]));
}

/** その場所に品物を置く（null なら外す）。持っていない品・場所に合わない品は断る。 */
export async function setLoadout(
  db: Executor,
  userId: string,
  slot: LoadoutSlot,
  itemId: string | null,
  now: Date = new Date(),
): Promise<Partial<Record<LoadoutSlot, string>>> {
  if (itemId === null) {
    await db
      .delete(schema.plazaLoadout)
      .where(and(eq(schema.plazaLoadout.userId, userId), eq(schema.plazaLoadout.slot, slot)));
    return loadout(db, userId);
  }
  const item = catalogItem(itemId);
  if (!item || !fitsLoadout(slot, item)) {
    throw new ItemError(422, 'loadout_item', errorText.loadoutItem);
  }
  if (!(await ownedItems(db, userId, now)).includes(itemId)) {
    throw new ItemError(409, 'item_not_owned', errorText.itemNotOwned);
  }
  await db
    .insert(schema.plazaLoadout)
    .values({ userId, slot, itemId })
    .onConflictDoUpdate({
      target: [schema.plazaLoadout.userId, schema.plazaLoadout.slot],
      set: { itemId, updatedAt: now },
    });
  return loadout(db, userId);
}
