import { and, eq, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';
import {
  assertCanBeChild,
  type ChildLink,
  deleteLink,
  hasChildren,
  liveUnionParents,
  lockFamilyLinks,
  pickLink,
} from './family-links.js';
import { searchTextFor } from './persons.js';

type AuditRow = typeof schema.auditLog.$inferSelect;
type Values = Record<string, unknown>;

/** 書き戻さない列。版や時刻は、戻した時点のものにする。 */
const notRestored = new Set(['id', 'version', 'createdAt', 'updatedAt', 'deletedAt', 'searchText']);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 親子のつながりを戻す。外したものは付け直し、付けたものは外し、移したものは元の組へ。 */
async function revertLink(db: Database, entry: AuditRow): Promise<Values> {
  const before = entry.before as ChildLink | null;
  const after = entry.after as (ChildLink & { createdUnion?: boolean }) | null;
  await lockFamilyLinks(db);
  if (after) {
    const [current] = await db
      .select()
      .from(schema.unionChildren)
      .where(
        and(
          eq(schema.unionChildren.unionId, after.unionId),
          eq(schema.unionChildren.childId, after.childId),
        ),
      );
    // その後に動かされたり外されたりしていたら、あとの操作を消さないように断る。
    if (!current) throw conflict();
  }
  if (before && after && before.unionId === after.unionId) {
    await db
      .update(schema.unionChildren)
      .set({ relation: before.relation })
      .where(
        and(
          eq(schema.unionChildren.unionId, before.unionId),
          eq(schema.unionChildren.childId, before.childId),
        ),
      );
    return pickLink(before);
  }
  if (before) {
    const parents = await liveUnionParents(db, before.unionId);
    if (!parents) throw conflict();
    await assertCanBeChild(db, before.childId, parents, after?.unionId ?? null);
  }
  if (after) {
    await deleteLink(db, after.unionId, after.childId);
    // その操作のために作った組は、ほかの子がいなければ一緒に片付ける。
    if (after.createdUnion && !(await hasChildren(db, after.unionId)))
      await db
        .update(schema.unions)
        .set({ deletedAt: new Date() })
        .where(eq(schema.unions.id, after.unionId));
  }
  if (!before) return {};
  const values = pickLink(before);
  await db
    .insert(schema.unionChildren)
    .values({ id: uuidv7(), ...values })
    .onConflictDoUpdate({
      target: [schema.unionChildren.unionId, schema.unionChildren.childId],
      set: { relation: values.relation },
    });
  return { ...values };
}

/** 付けた夫婦のつながりを外す。子がついたあとでは、子の親が消えてしまうので断る。 */
async function revertNewUnion(db: Database, entry: AuditRow): Promise<Values> {
  if (await hasChildren(db, entry.entityId)) throw conflict();
  const [row] = await db
    .update(schema.unions)
    .set({ deletedAt: new Date() })
    .where(and(eq(schema.unions.id, entry.entityId), isNull(schema.unions.deletedAt)))
    .returning();
  if (!row) throw conflict();
  return {};
}

/**
 * 人物や夫婦の記録を戻す。その変更で変わった項目だけを戻すので、あとから直した別の項目は消えない。
 * `strict` のときは、同じ項目があとから変えられていたら断る。
 */
async function revertRow(db: Database, entry: AuditRow, strict: boolean): Promise<Values> {
  const table = entry.entityType === 'person' ? schema.persons : schema.unions;
  const before = entry.before as Values;
  const after = (entry.after ?? {}) as Values;
  const values: Values = {};
  if (entry.action === 'delete') values.deletedAt = null;
  else
    for (const [key, value] of Object.entries(before))
      if (!notRestored.has(key) && !same(value, after[key])) values[key] = value;

  if (strict && entry.action !== 'delete') {
    const [current] = await db
      .select()
      .from(table)
      .where(eq(table.id, entry.entityId))
      .for('update');
    const now = current as Values | undefined;
    if (!now || now.deletedAt || Object.keys(values).some((key) => !same(now[key], after[key])))
      throw conflict();
  }
  const [row] = await db
    .update(table)
    .set({ ...values, version: sql`${table.version} + 1` } as never)
    .where(eq(table.id, entry.entityId))
    .returning();
  // 名前を戻したら、検索に使う読みも合わせ直す。
  if (row && entry.entityType === 'person')
    await db
      .update(schema.persons)
      .set({ searchText: searchTextFor(row as typeof schema.persons.$inferSelect) })
      .where(eq(schema.persons.id, entry.entityId));
  return values;
}

/**
 * 1件の変更を元に戻し、戻したことも履歴に残す。トランザクションの中で呼ぶ。
 * `undo` は、自分が今した操作を取り消すとき（足したつながりも外せる。あとから変えられていたら断る）。
 */
export async function revertAudit(
  tx: Database,
  user: AuthUser,
  id: string,
  { undo = false }: { undo?: boolean } = {},
): Promise<string> {
  const [entry] = await tx
    .select()
    .from(schema.auditLog)
    .where(eq(schema.auditLog.id, id))
    .for('update');
  if (!entry) throw notFound(errorText.historyNotFound);
  if (entry.revertedAt) throw badRequest(errorText.alreadyReverted);
  const link = entry.entityType === 'union_child';
  if (!link && entry.entityType !== 'person' && entry.entityType !== 'union')
    throw badRequest(errorText.notRevertible);
  // 履歴の画面からは、新しく足したものは戻せない（人やつながりは、それぞれの画面で外す）。
  const addedLink = undo && entry.action === 'create' && entry.entityType !== 'person';
  if (!entry.before && !addedLink) throw badRequest(errorText.revertMissing);

  const values = link
    ? await revertLink(tx, entry)
    : entry.before
      ? await revertRow(tx, entry, undo)
      : await revertNewUnion(tx, entry);
  await tx
    .update(schema.auditLog)
    .set({ revertedAt: new Date(), revertedByUserId: user.id })
    .where(eq(schema.auditLog.id, id));
  await recordAudit(tx, user, {
    action: 'revert',
    entityType: entry.entityType,
    entityId: entry.entityId,
    after: values,
  });
  return entry.entityId;
}
