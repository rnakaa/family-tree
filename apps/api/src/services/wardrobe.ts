import {
  type GiftDrop,
  giftableItems,
  giftDay,
  nextGiftAt,
  rareItems,
  sanitizeBubble,
  starterItems,
  wearItem,
} from '@family-tree/plaza';
import { and, asc, desc, eq, isNull, ne } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { ApiError, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';

/**
 * きせかえとプレゼント（rnakaa/family-tree#8）。
 */

/** 持っている服（最初から持っているものも含む）。 */
export async function ownedItems(db: Database, userId: string): Promise<string[]> {
  const rows = await db
    .select({ itemId: schema.plazaWardrobe.itemId })
    .from(schema.plazaWardrobe)
    .where(eq(schema.plazaWardrobe.userId, userId))
    .orderBy(asc(schema.plazaWardrobe.createdAt));
  return [...new Set([...starterItems, ...rows.map((row) => row.itemId)])];
}

/** 服を1着ふやす（プレゼントを開けた・ゲームの景品）。もう持っていれば何もしない。 */
export async function grantItem(
  db: Database,
  userId: string,
  itemId: string,
  source: 'gift' | 'reward',
): Promise<void> {
  if (!wearItem(itemId)) return;
  await db.insert(schema.plazaWardrobe).values({ userId, itemId, source }).onConflictDoNothing();
}

/** ゲームの景品：まだ持っていないレアな服を1つ贈る（全部持っていれば、どれか1つ）。 */
export async function awardRareItem(
  db: Database,
  userId: string,
  random: () => number = Math.random,
): Promise<string> {
  const owned = new Set(await ownedItems(db, userId));
  const fresh = rareItems.filter((item) => !owned.has(item.id));
  const pool = fresh.length > 0 ? fresh : rareItems;
  const item = pool[Math.floor(random() * pool.length)]!;
  await grantItem(db, userId, item.id, 'reward');
  return item.id;
}

export interface GiftStatus {
  /** 今日（日本時間）はもう贈った。 */
  sent: { to: { id: string; name: string }; itemId: string } | null;
  /** 次に贈れるようになる時刻。 */
  resetAt: string;
}

export async function giftStatus(
  db: Database,
  userId: string,
  now = new Date(),
): Promise<GiftStatus> {
  const [row] = await db
    .select({
      toId: schema.plazaGifts.toUserId,
      toName: schema.user.name,
      itemId: schema.plazaGifts.itemId,
    })
    .from(schema.plazaGifts)
    .innerJoin(schema.user, eq(schema.user.id, schema.plazaGifts.toUserId))
    .where(
      and(eq(schema.plazaGifts.fromUserId, userId), eq(schema.plazaGifts.giftDay, giftDay(now))),
    )
    .limit(1);
  return {
    sent: row ? { to: { id: row.toId, name: row.toName }, itemId: row.itemId } : null,
    resetAt: nextGiftAt(now).toISOString(),
  };
}

/** まだ開けていないプレゼント（中身は開けるまで秘密）。 */
export async function unopenedGifts(db: Database, userId: string): Promise<GiftDrop[]> {
  const rows = await db
    .select({
      id: schema.plazaGifts.id,
      fromId: schema.plazaGifts.fromUserId,
      fromName: schema.user.name,
      message: schema.plazaGifts.message,
    })
    .from(schema.plazaGifts)
    .innerJoin(schema.user, eq(schema.user.id, schema.plazaGifts.fromUserId))
    .where(and(eq(schema.plazaGifts.toUserId, userId), isNull(schema.plazaGifts.openedAt)))
    .orderBy(desc(schema.plazaGifts.createdAt))
    .limit(20);
  return rows.map((row) => ({
    id: row.id,
    from: { id: row.fromId, name: row.fromName },
    to: userId,
    message: row.message,
  }));
}

/** プレゼントを贈れる相手（アカウントのある家族。自分と、止められた人は除く）。 */
export async function giftRecipients(
  db: Database,
  userId: string,
): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(schema.user)
    .where(and(ne(schema.user.id, userId), isNull(schema.user.disabledAt)))
    .orderBy(asc(schema.user.name));
}

export class GiftError extends ApiError {}

/** 1日1回のプレゼントを贈る。今日もう贈っていたら 409。 */
export async function sendGift(
  db: Database,
  from: { id: string; name: string },
  input: { to: string; item: string; message?: string },
  now = new Date(),
): Promise<GiftDrop> {
  if (input.to === from.id) throw new GiftError(400, 'gift_self', errorText.giftSelf);
  if (!giftableItems.some((item) => item.id === input.item)) {
    throw new GiftError(422, 'gift_item', errorText.giftItem);
  }
  const [recipient] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.id, input.to), isNull(schema.user.disabledAt)))
    .limit(1);
  if (!recipient) throw notFound(errorText.giftRecipientNotFound);

  const message = sanitizeBubble(input.message ?? '') ?? '';
  try {
    const [row] = await db
      .insert(schema.plazaGifts)
      .values({
        fromUserId: from.id,
        toUserId: input.to,
        itemId: input.item,
        message,
        giftDay: giftDay(now),
      })
      .returning({ id: schema.plazaGifts.id });
    return { id: row!.id, from, to: input.to, message };
  } catch (error) {
    // 1日1回は、DBの一意制約（plaza_gifts_one_per_day）で守る。同時に押しても1回だけ通る。
    const code =
      (error as { code?: string; cause?: { code?: string } }).code ??
      (error as { cause?: { code?: string } }).cause?.code;
    if (code === '23505') {
      throw new GiftError(409, 'gift_limit', errorText.giftLimit);
    }
    throw error;
  }
}

/** 届いたプレゼントを開ける。中身がクローゼットに入る。2回開けても同じ中身が返る。 */
export async function openGift(
  db: Database,
  userId: string,
  giftId: string,
  now = new Date(),
): Promise<{ item: string; firstTime: boolean }> {
  const [gift] = await db
    .select({ itemId: schema.plazaGifts.itemId, openedAt: schema.plazaGifts.openedAt })
    .from(schema.plazaGifts)
    .where(and(eq(schema.plazaGifts.id, giftId), eq(schema.plazaGifts.toUserId, userId)))
    .limit(1);
  if (!gift) throw notFound(errorText.giftNotFound);
  if (gift.openedAt) return { item: gift.itemId, firstTime: false };
  const opened = await db
    .update(schema.plazaGifts)
    .set({ openedAt: now })
    .where(and(eq(schema.plazaGifts.id, giftId), isNull(schema.plazaGifts.openedAt)))
    .returning({ id: schema.plazaGifts.id });
  await grantItem(db, userId, gift.itemId, 'gift');
  return { item: gift.itemId, firstTime: opened.length > 0 };
}
