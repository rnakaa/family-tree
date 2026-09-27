import { type Notice, type NoticeKind, type NoticePayloads, noticeRules } from '@family-tree/plaza';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { type Database, schema } from '../db/index.js';
import { publish } from './plaza-events.js';

/**
 * 知らせ（rnakaa/family-tree#31）。種類ごとの扱い（残すか・どこで出すか）は packages/plaza の noticeRules。
 * 残す知らせは受信箱（plaza_notices）に入れ、どれもリアルタイムで本人の画面へ届ける
 * （API → plaza-events → realtime の hub → 本人）。
 */

const table = schema.plazaNotices;

/** 受信箱に出す数。 */
const INBOX_LIMIT = 50;

function toNotice(row: typeof table.$inferSelect): Notice {
  return {
    id: row.id,
    kind: row.kind as NoticeKind,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  } as Notice;
}

/** 1人に知らせる。残す種類なら受信箱にも入れる。 */
export async function notify<K extends NoticeKind>(
  db: Database,
  userId: string,
  kind: K,
  payload: NoticePayloads[K],
  now: Date = new Date(),
): Promise<Notice> {
  let notice: Notice;
  if (noticeRules[kind].keep) {
    const [row] = await db
      .insert(table)
      .values({ userId, kind, payload: { ...payload }, createdAt: now })
      .returning();
    notice = toNotice(row!);
  } else {
    notice = {
      id: uuidv7(),
      kind,
      payload,
      createdAt: now.toISOString(),
      readAt: null,
    } as Notice;
  }
  await publish({ kind: 'notice', to: userId, notice });
  return notice;
}

/** 受信箱：新しい順の知らせと、読んでいない数。 */
export async function listNotices(
  db: Database,
  userId: string,
): Promise<{ notices: Notice[]; unread: number }> {
  const [rows, [count]] = await Promise.all([
    db
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), inArray(table.kind, knownKinds())))
      .orderBy(desc(table.createdAt))
      .limit(INBOX_LIMIT),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(table)
      .where(
        and(eq(table.userId, userId), isNull(table.readAt), inArray(table.kind, knownKinds())),
      ),
  ]);
  return { notices: rows.map(toNotice), unread: count?.total ?? 0 };
}

/** いまの画面が知っている種類（古い種類の行が残っていても、出さない）。 */
function knownKinds(): NoticeKind[] {
  return Object.keys(noticeRules) as NoticeKind[];
}

/** 読んだことにする（ids を渡したらそれだけ、all ならぜんぶ）。読んでいない数を返す。 */
export async function markRead(
  db: Database,
  userId: string,
  input: { ids?: string[]; all?: boolean },
  now: Date = new Date(),
): Promise<{ unread: number }> {
  if (input.all || input.ids?.length) {
    await db
      .update(table)
      .set({ readAt: now })
      .where(
        and(
          eq(table.userId, userId),
          isNull(table.readAt),
          input.all ? undefined : inArray(table.id, input.ids!),
        ),
      );
  }
  return { unread: (await listNotices(db, userId)).unread };
}

/** プレゼントを開けたら、その知らせも読んだことにする。 */
export async function markGiftNoticeRead(
  db: Database,
  userId: string,
  giftId: string,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(table)
    .set({ readAt: now })
    .where(
      and(
        eq(table.userId, userId),
        eq(table.kind, 'gift'),
        isNull(table.readAt),
        sql`${table.payload}->>'giftId' = ${giftId}`,
      ),
    );
}
