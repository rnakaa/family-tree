import type { SetParentsInput } from '@family-tree/shared';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';
import { badRequest, conflict } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';
import { descendantsOf, findCoupleUnion, insertUnion, loadPerson, singleUnion } from './persons.js';

export type ChildLink = Pick<
  typeof schema.unionChildren.$inferSelect,
  'unionId' | 'childId' | 'relation' | 'position'
>;

/**
 * 親子のつなぎ方を変える操作を、1つずつ順に行う（トランザクションが終わるまで）。
 * 2人が同時に「互いを親にする」と、どちらの確かめも通って家系が輪になってしまうため。
 */
export async function lockFamilyLinks(tx: Database): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('family-links'))`);
}

/**
 * その子を、その2人（か1人）の子にしてよいか。自分や自分の子孫は親にできず、
 * 同じ人が二重に親になることもない。`except` は、これから離れる組。
 */
export async function assertCanBeChild(
  db: Database,
  childId: string,
  parentIds: readonly string[],
  except: string | null,
): Promise<void> {
  const descendants = await descendantsOf(db, childId);
  if (parentIds.some((id) => descendants.has(id))) throw badRequest(errorText.lineageCycle);
  const rows = await db
    .select({ a: schema.unions.partnerAId, b: schema.unions.partnerBId })
    .from(schema.unionChildren)
    .innerJoin(schema.unions, eq(schema.unions.id, schema.unionChildren.unionId))
    .where(
      and(
        eq(schema.unionChildren.childId, childId),
        isNull(schema.unions.deletedAt),
        except ? ne(schema.unions.id, except) : undefined,
      ),
    );
  if (rows.some((row) => parentIds.some((id) => id === row.a || id === row.b)))
    throw badRequest(errorText.alreadyParent);
}

/** つなぐ先の組を決める。なければ作る（作ったことは、戻すときのために覚えておく）。 */
async function targetUnion(
  db: Database,
  childId: string,
  from: string | null,
  to: SetParentsInput['to'],
): Promise<{ id: string; created: boolean }> {
  if ('unionId' in to) {
    const [union] = await db
      .select()
      .from(schema.unions)
      .where(and(eq(schema.unions.id, to.unionId), isNull(schema.unions.deletedAt)))
      .for('update');
    // 画面で見ていた夫婦と違っていたら、言葉で確かめた内容と変わってしまうので断る。
    if (!union || union.version !== to.version) throw conflict();
    if (union.id === from) throw badRequest(errorText.alreadyParent);
    const parents = [union.partnerAId, union.partnerBId].filter((id): id is string => !!id);
    await assertCanBeChild(db, childId, parents, from);
    return { id: union.id, created: false };
  }
  const [one, two] = to.parents;
  if (!one || one === two) throw badRequest(errorText.samePerson);
  for (const id of to.parents) await loadPerson(db, id);
  await assertCanBeChild(db, childId, to.parents, from);
  const existing = two ? await findCoupleUnion(db, one, two) : await singleUnion(db, one);
  if (existing) {
    if (existing.id === from) throw badRequest(errorText.alreadyParent);
    return { id: existing.id, created: false };
  }
  const union = await insertUnion(db, {
    partnerAId: one,
    partnerBId: two ?? null,
    type: 'unknown',
  });
  return { id: union.id, created: true };
}

/**
 * 子を、ある夫婦（か1人の親）の子にする。`from` があれば、そこから移す。
 * 関係の種類（養子など）は保ち、履歴は1つだけ残すので、戻すのも1回で済む。
 * かならずトランザクションの中で呼ぶ。
 */
export async function setParents(
  tx: Database,
  user: AuthUser,
  childId: string,
  input: SetParentsInput,
): Promise<{ unionId: string; auditId: string }> {
  await lockFamilyLinks(tx);
  await loadPerson(tx, childId);
  const { from } = input;
  let before: ChildLink | null = null;
  if (from) {
    const [link] = await tx
      .select()
      .from(schema.unionChildren)
      .where(and(eq(schema.unionChildren.unionId, from), eq(schema.unionChildren.childId, childId)))
      .for('update');
    // 見ていた線が、もうない（ほかの人が先に動かしたか外した）。
    if (!link) throw conflict();
    before = pickLink(link);
  }
  const target = await targetUnion(tx, childId, from, input.to);
  if (before) await deleteLink(tx, before.unionId, childId);
  const [max] = await tx
    .select({ value: sql<number | null>`max(${schema.unionChildren.position})` })
    .from(schema.unionChildren)
    .where(eq(schema.unionChildren.unionId, target.id));
  const after: ChildLink = {
    unionId: target.id,
    childId,
    relation: before?.relation ?? input.relation,
    position: (max?.value ?? -1) + 1,
  };
  await tx.insert(schema.unionChildren).values({ id: uuidv7(), ...after });
  const auditId = await recordAudit(tx, user, {
    action: before ? 'update' : 'create',
    entityType: 'union_child',
    entityId: `${target.id}:${childId}`,
    before,
    after: target.created ? { ...after, createdUnion: true } : after,
  });
  return { unionId: target.id, auditId };
}

export const pickLink = (row: ChildLink): ChildLink => ({
  unionId: row.unionId,
  childId: row.childId,
  relation: row.relation,
  position: row.position,
});

export async function deleteLink(db: Database, unionId: string, childId: string) {
  return db
    .delete(schema.unionChildren)
    .where(
      and(eq(schema.unionChildren.unionId, unionId), eq(schema.unionChildren.childId, childId)),
    )
    .returning();
}

/** 生きている組と、その親たち。消えていれば null。 */
export async function liveUnionParents(db: Database, unionId: string): Promise<string[] | null> {
  const [union] = await db
    .select({ a: schema.unions.partnerAId, b: schema.unions.partnerBId })
    .from(schema.unions)
    .where(and(eq(schema.unions.id, unionId), isNull(schema.unions.deletedAt)));
  return union ? [union.a, union.b].filter((id): id is string => !!id) : null;
}

export async function hasChildren(db: Database, unionId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.unionChildren.id })
    .from(schema.unionChildren)
    .innerJoin(schema.persons, eq(schema.persons.id, schema.unionChildren.childId))
    .where(and(eq(schema.unionChildren.unionId, unionId), isNull(schema.persons.deletedAt)))
    .limit(1);
  return rows.length > 0;
}
