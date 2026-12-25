import { type CreateSelfInput, displayName, type Locale } from '@family-tree/shared';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import type { AuthUser } from '../auth.js';
import { type Database, getDb, schema, type Transaction } from '../db/index.js';
import { ApiError, badRequest, conflict, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { unnamed } from '../i18n/text.js';
import { logger } from '../logger.js';
import { recordAudit } from './audit.js';
import { publishChange } from './events.js';
import { notify } from './notices.js';
import { createPerson, namesOf } from './persons.js';

/**
 * アカウントと、家系図の中の「自分」をつなぐ。
 * 本人が選ぶときも、管理者がメンバーの画面でつなぐときも、招待でつなぐときも、必ずここの決まりを通す。
 * - 1人の人物につながるアカウントは1つだけ
 * - 削除した人物と、亡くなった人物にはつなげない
 */

/**
 * その人物に、このアカウントをつないでよいか。だめなら、理由の分かるエラーにする。
 * 人物の行を押さえてから見るので、2人が同時に同じ人物を選んでも、通るのは片方だけ。
 * 押さえたまま書き込めるよう、呼ぶ側のトランザクションの中で使う（アカウントの行 → 人物の行の順に押さえる）。
 */
export async function assertLinkable(
  tx: Transaction,
  userId: string,
  personId: string,
): Promise<void> {
  const [person] = await tx
    .select({
      deletedAt: schema.persons.deletedAt,
      isLiving: schema.persons.isLiving,
      deathDate: schema.persons.deathDate,
    })
    .from(schema.persons)
    .where(eq(schema.persons.id, personId))
    .for('no key update');
  if (!person || person.deletedAt) throw notFound(errorText.personNotFound);
  if (!person.isLiving || person.deathDate) throw badRequest(errorText.personNotLiving);
  const [holder] = await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.personId, personId), ne(schema.user.id, userId)))
    .limit(1);
  if (holder) throw new ApiError(409, 'person_taken', errorText.personTaken);
}

/** アカウントの行を押さえて、いまつながっている人物を返す。 */
export async function lockLink(tx: Transaction, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ personId: schema.user.personId })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .for('no key update');
  if (!row) throw notFound();
  return row.personId;
}

async function setLink(
  tx: Transaction,
  user: AuthUser,
  before: string | null,
  personId: string | null,
): Promise<void> {
  if (personId) await assertLinkable(tx, user.id, personId);
  await tx.update(schema.user).set({ personId }).where(eq(schema.user.id, user.id));
  await recordAudit(tx as unknown as Database, user, {
    action: 'update',
    entityType: 'user',
    entityId: user.id,
    before: { personId: before },
    after: { personId, via: 'self' },
  });
}

/** ほかのアカウントとつながっている人物（選ぶ画面で、選べないことを見せるため。だれとつながっているかは返さない）。 */
export async function takenPersonIds(userId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ personId: schema.user.personId })
    .from(schema.user)
    .where(and(isNotNull(schema.user.personId), ne(schema.user.id, userId)));
  return rows.map((row) => row.personId!);
}

/** 登録済みの人物から、自分を選ぶ（null なら外す）。 */
export async function chooseSelf(user: AuthUser, personId: string | null): Promise<void> {
  const changed = await getDb().transaction(async (tx) => {
    const before = await lockLink(tx, user.id);
    if (before === personId) return false;
    await setLink(tx, user, before, personId);
    return true;
  });
  if (changed && personId) await tellOwners(user, personId);
}

/** 自分を家系図に足して、同時につなぐ。途中で失敗したら、足した人も、つながりも残らない。 */
export async function createSelf(user: AuthUser, input: CreateSelfInput): Promise<string> {
  const { replaces, ...person } = input;
  const id = await getDb().transaction(async (tx) => {
    const before = await lockLink(tx, user.id);
    // 2回押したときや、ほかの画面でもうつないだときに、同じ人を二重に足さない。
    if (before !== replaces) throw conflict();
    const created = await createPerson(tx as unknown as Database, user, person);
    await setLink(tx, user, before, created.id);
    return created.id;
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  await tellOwners(user, id);
  return id;
}

/** だれが、どの人物を自分として選んだかを、オーナーに知らせる。失敗しても、つなぐのはすんでいる。 */
async function tellOwners(user: AuthUser, personId: string): Promise<void> {
  const db = getDb();
  try {
    const [person] = await db.select().from(schema.persons).where(eq(schema.persons.id, personId));
    if (!person) return;
    const owners = await db
      .select({ id: schema.user.id, locale: schema.user.locale })
      .from(schema.user)
      .where(
        and(
          eq(schema.user.role, 'owner'),
          isNull(schema.user.disabledAt),
          ne(schema.user.id, user.id),
        ),
      );
    for (const owner of owners) {
      const locale = owner.locale as Locale;
      await notify(db, owner.id, 'claimed', {
        member: { id: user.id, name: user.name ?? '' },
        person: { id: personId, name: displayName(namesOf(person), { locale }) || unnamed(locale) },
      });
    }
  } catch (error) {
    logger.error({ err: error }, '自分を選んだことを、オーナーに知らせられませんでした');
  }
}
