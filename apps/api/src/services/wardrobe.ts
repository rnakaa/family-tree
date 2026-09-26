import {
  BOUGHT_GIFTS_PER_DAY,
  catalogItem,
  type GiftDrop,
  type GiftWrap,
  giftableItems,
  giftDay,
  nextGiftAt,
  onSale,
  rareItems,
  sanitizeBubble,
} from '@family-tree/plaza';
import { and, asc, count, desc, eq, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { announceWallet, coinDay, grantCoins, spendWithin } from './coins.js';
import { grantItem, ownedItems } from './inventory.js';

/**
 * きせかえとプレゼント（rnakaa/family-tree#8）。持ち物そのものは inventory.ts（#24）。
 */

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
      wrap: schema.plazaGifts.wrap,
    })
    .from(schema.plazaGifts)
    .innerJoin(schema.user, eq(schema.user.id, schema.plazaGifts.fromUserId))
    .where(
      and(
        eq(schema.plazaGifts.toUserId, userId),
        isNull(schema.plazaGifts.openedAt),
        isNull(schema.plazaGifts.refundedAt),
      ),
    )
    .orderBy(desc(schema.plazaGifts.createdAt))
    .limit(20);
  return rows.map((row) => ({
    id: row.id,
    from: { id: row.fromId, name: row.fromName },
    to: userId,
    message: row.message,
    wrap: (row.wrap as GiftWrap | null) ?? null,
  }));
}

/**
 * 生きている家族のアカウントの条件（#26）。家系図の人物につながっていれば、その人が生きていること。
 * 人物につながっていないアカウント（家系図にまだいない人）は、生きている家族として扱う。
 */
function livingAccount(): SQL {
  return or(
    isNull(schema.persons.id),
    and(
      eq(schema.persons.isLiving, true),
      sql`(${schema.persons.deathDate} is null or ${schema.persons.deathDate} = 'null'::jsonb)`,
    ),
  )!;
}

/** アカウントと、つながっている人物（消した人物は、つながっていないことにする）。 */
function withPerson(db: Executor) {
  return db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(schema.user)
    .leftJoin(
      schema.persons,
      and(eq(schema.persons.id, schema.user.personId), isNull(schema.persons.deletedAt)),
    );
}

/** プレゼントを贈れる相手（生きている家族のアカウント。自分と、止められた人は除く）。 */
export async function giftRecipients(
  db: Database,
  userId: string,
): Promise<{ id: string; name: string }[]> {
  return withPerson(db)
    .where(and(ne(schema.user.id, userId), isNull(schema.user.disabledAt), livingAccount()))
    .orderBy(asc(schema.user.name));
}

/** 贈れる相手か（生きている家族で、止められていない）。 */
async function livingRecipient(db: Executor, userId: string): Promise<boolean> {
  const [row] = await withPerson(db)
    .where(and(eq(schema.user.id, userId), isNull(schema.user.disabledAt), livingAccount()))
    .limit(1);
  return !!row;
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
  // 亡くなった方の人物につながっているアカウントには贈れない（#26）。
  if (!(await livingRecipient(db, input.to))) throw notFound(errorText.giftRecipientNotFound);

  const message = sanitizeBubble(input.message ?? '') ?? '';
  try {
    const [row] = await db
      .insert(schema.plazaGifts)
      .values({
        fromUserId: from.id,
        toUserId: input.to,
        itemId: input.item,
        message,
        kind: 'free',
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
    .select({
      itemId: schema.plazaGifts.itemId,
      quantity: schema.plazaGifts.quantity,
      openedAt: schema.plazaGifts.openedAt,
      refundedAt: schema.plazaGifts.refundedAt,
    })
    .from(schema.plazaGifts)
    .where(and(eq(schema.plazaGifts.id, giftId), eq(schema.plazaGifts.toUserId, userId)))
    .limit(1);
  // コインを返した贈り物は、もうない。
  if (!gift || gift.refundedAt) throw notFound(errorText.giftNotFound);
  if (gift.openedAt) return { item: gift.itemId, firstTime: false };
  const opened = await db
    .update(schema.plazaGifts)
    .set({ openedAt: now })
    .where(
      and(
        eq(schema.plazaGifts.id, giftId),
        isNull(schema.plazaGifts.openedAt),
        isNull(schema.plazaGifts.refundedAt),
      ),
    )
    .returning({ id: schema.plazaGifts.id });
  // 開けたのが今回なら、中身を入れる（2回開けても、二重には入らない）。
  if (opened.length > 0) {
    await grantItem(db, userId, gift.itemId, 'gift', { quantity: gift.quantity, now });
  }
  return { item: gift.itemId, firstTime: opened.length > 0 };
}

export interface GiftBuyInput {
  to: string;
  itemId: string;
  message?: string;
  wrap?: GiftWrap | null;
  /** 1回の「贈る」ごとの鍵（二度押しで二重に贈らない）。 */
  key: string;
}

/**
 * お店の品を買って、家族に贈る（#26）。コインは贈る人から出る。相手はひろばにいなくてよく、
 * 次にひろばへ来たときに箱が落ちてくる。1日10回まで。
 * 服を相手がもう持っている（か、まだ開けていない贈り物の中にある）ときは、無駄にならないよう断る。
 */
export async function buyGift(
  db: Database,
  from: { id: string; name: string },
  input: GiftBuyInput,
  now: Date = new Date(),
): Promise<{ gift: GiftDrop; spent: number; duplicate: boolean }> {
  if (input.to === from.id) throw new GiftError(400, 'gift_self', errorText.giftSelf);
  const item = catalogItem(input.itemId);
  if (!item?.giftable || !onSale(item, coinDay(now))) {
    throw new GiftError(409, 'not_on_sale', errorText.notOnSale);
  }
  if (!(await livingRecipient(db, input.to))) throw notFound(errorText.giftRecipientNotFound);
  const message = sanitizeBubble(input.message ?? '') ?? '';
  const quantity = item.kind === 'bait' ? item.bait.pack : 1;
  const day = giftDay(now);

  const result = await db.transaction(async (tx) => {
    const change = await spendWithin(tx, from.id, item.price!, 'gift', {
      key: `gift:${from.id}:${input.key}`,
      ref: item.id,
      counterparty: input.to,
      now,
    });
    if (change.duplicate) return { change, id: null };
    // 財布をロックしたあとなので、同じ人の贈り物は1つずつ数えられる。
    const [today] = await tx
      .select({ total: count() })
      .from(schema.plazaGifts)
      .where(
        and(
          eq(schema.plazaGifts.fromUserId, from.id),
          eq(schema.plazaGifts.giftDay, day),
          eq(schema.plazaGifts.kind, 'bought'),
        ),
      );
    if ((today?.total ?? 0) >= BOUGHT_GIFTS_PER_DAY) {
      throw new GiftError(409, 'gift_bought_limit', errorText.giftBoughtLimit);
    }
    if (!item.stackable) {
      const [waiting] = await tx
        .select({ id: schema.plazaGifts.id })
        .from(schema.plazaGifts)
        .where(
          and(
            eq(schema.plazaGifts.toUserId, input.to),
            eq(schema.plazaGifts.itemId, item.id),
            isNull(schema.plazaGifts.openedAt),
            isNull(schema.plazaGifts.refundedAt),
          ),
        )
        .limit(1);
      if (waiting || (await ownedItems(tx, input.to, now)).includes(item.id)) {
        throw new GiftError(409, 'recipient_has', errorText.giftRecipientHas);
      }
    }
    const [row] = await tx
      .insert(schema.plazaGifts)
      .values({
        fromUserId: from.id,
        toUserId: input.to,
        itemId: item.id,
        message,
        kind: 'bought',
        wrap: input.wrap ?? null,
        quantity,
        price: item.price,
        giftDay: day,
      })
      .returning({ id: schema.plazaGifts.id });
    return { change, id: row!.id };
  });
  await announceWallet(from.id, result.change, 'gift');
  return {
    gift: {
      id: result.id ?? '',
      from,
      to: input.to,
      message,
      wrap: input.wrap ?? null,
    },
    spent: -result.change.delta,
    duplicate: result.change.duplicate,
  };
}

/**
 * 相手のアカウントが止められたとき、まだ開けられていない「買った贈り物」のコインを、
 * 贈った人に返す（#26）。返した贈り物は、もう開けられない。
 */
export async function refundGiftsTo(db: Database, userId: string, now: Date = new Date()) {
  const gifts = await db
    .update(schema.plazaGifts)
    .set({ refundedAt: now })
    .where(
      and(
        eq(schema.plazaGifts.toUserId, userId),
        eq(schema.plazaGifts.kind, 'bought'),
        isNull(schema.plazaGifts.openedAt),
        isNull(schema.plazaGifts.refundedAt),
      ),
    )
    .returning({
      id: schema.plazaGifts.id,
      from: schema.plazaGifts.fromUserId,
      itemId: schema.plazaGifts.itemId,
      price: schema.plazaGifts.price,
    });
  for (const gift of gifts) {
    if (!gift.price) continue;
    await grantCoins(db, gift.from, gift.price, 'refund', {
      key: `refund:${gift.id}`,
      ref: gift.itemId,
      counterparty: userId,
      now,
    });
  }
  return gifts.length;
}
