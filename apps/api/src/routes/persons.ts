import {
  addChildSchema,
  childRelationSchema,
  createPersonSchema,
  displayName,
  relationAnchorSchema,
  reorderChildrenSchema,
  setParentsSchema,
  updatePersonSchema,
  uuidSchema,
} from '@family-tree/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { type Database, getDb, schema } from '../db/index.js';
import { badRequest, notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import { errorText } from '../i18n/errors.js';
import { unnamed } from '../i18n/text.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { collectAudits, recordAudit } from '../services/audit.js';
import { publishChange } from '../services/events.js';
import { lockFamilyLinks, setParents } from '../services/family-links.js';
import {
  addChild,
  createPerson,
  linkRelation,
  listDeletedPersons,
  loadPerson,
  loadPersonDetail,
  namesOf,
  restorePerson,
  softDeletePerson,
  updatePerson,
} from '../services/persons.js';
import { localizePlace } from '../services/places.js';

const idParams = z.object({ id: uuidSchema });

export const personRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/persons/deleted',
  summary: '削除した人物の一覧（元に戻すため）',
  tags: ['persons'],
});
personRoutes.get('/persons/deleted', requireRole('editor'), async (c) => {
  const locale = currentLocale(c);
  const rows = await listDeletedPersons(getDb(), 50);
  return c.json(
    rows.map((row) => ({
      id: row.id,
      display: displayName(namesOf(row), { locale }) || unnamed(locale),
      birthYear: row.birthDate?.year ?? null,
      deletedAt: row.deletedAt,
    })),
  );
});

doc({
  method: 'get',
  path: '/api/v1/persons/:id',
  summary: '詳細プロフィールを取得する',
  tags: ['persons'],
  params: idParams,
});
personRoutes.get('/persons/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  const detail = await loadPersonDetail(getDb(), user, id);
  const locale = currentLocale(c);
  return c.json({ ...detail, places: detail.places.map((place) => localizePlace(place, locale)) });
});

doc({
  method: 'post',
  path: '/api/v1/persons',
  summary: '人物を追加する（関係も同時に作れる）',
  tags: ['persons'],
  body: createPersonSchema,
  status: 201,
});
personRoutes.post('/persons', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, createPersonSchema);
  const person = await createPerson(getDb(), user, input);
  publishChange({ type: 'tree', entityId: person.id, actorUserId: user.id });
  return c.json(person, 201);
});

doc({
  method: 'patch',
  path: '/api/v1/persons/:id',
  summary: 'プロフィールを更新する（versionで楽観ロック）',
  tags: ['persons'],
  params: idParams,
  body: updatePersonSchema,
});
personRoutes.patch('/persons/:id', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  // 閲覧者は自分自身のプロフィールだけ編集できる（要件 5章）。
  if (user.role === 'viewer' && user.personId !== id) throw notFound();
  const input = await parseBody(c, updatePersonSchema);
  const person = await updatePerson(getDb(), user, id, input);
  publishChange({ type: 'person', entityId: id, actorUserId: user.id });
  return c.json(person);
});

doc({
  method: 'delete',
  path: '/api/v1/persons/:id',
  summary: '人物を削除する（論理削除。復元できる）',
  tags: ['persons'],
  params: idParams,
});
personRoutes.delete('/persons/:id', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  await softDeletePerson(getDb(), user, id);
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});

doc({
  method: 'post',
  path: '/api/v1/persons/:id/restore',
  summary: '削除した人物を復元する',
  tags: ['persons'],
  params: idParams,
});
personRoutes.post('/persons/:id/restore', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  await restorePerson(getDb(), user, id);
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});

doc({
  method: 'post',
  path: '/api/v1/persons/:id/relations',
  summary: '既存の人物同士をつなぐ（親・子・配偶者・兄弟姉妹）',
  tags: ['persons'],
  params: idParams,
  body: relationAnchorSchema,
});
personRoutes.post('/persons/:id/relations', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  const anchor = await parseBody(c, relationAnchorSchema);
  if (anchor.personId === id) throw badRequest(errorText.samePerson);
  await loadPerson(getDb(), id);
  const auditIds = await getDb().transaction((tx) =>
    collectAudits(tx as unknown as Database, async (inner) => {
      await lockFamilyLinks(inner);
      await linkRelation(inner, user, id, anchor);
    }),
  );
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true, auditIds }, 201);
});

doc({
  method: 'post',
  path: '/api/v1/persons/:id/parents',
  summary: '子を、別の夫婦（か1人の親）の子にする。`from` の組からは離れ、関係の種類は保つ',
  tags: ['persons'],
  params: idParams,
  body: setParentsSchema,
});
personRoutes.post('/persons/:id/parents', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  const input = await parseBody(c, setParentsSchema);
  const saved = await getDb().transaction((tx) =>
    setParents(tx as unknown as Database, user, id, input),
  );
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true, unionId: saved.unionId, auditIds: [saved.auditId] });
});

const unionIdParams = z.object({ id: uuidSchema });

doc({
  method: 'post',
  path: '/api/v1/unions/:id/children',
  summary: '夫婦に子をつなぐ',
  tags: ['unions'],
  params: unionIdParams,
  body: addChildSchema,
});
personRoutes.post('/unions/:id/children', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, unionIdParams);
  const input = await parseBody(c, addChildSchema);
  await addChild(getDb(), user, id, input.childId, input.relation, input.position);
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true }, 201);
});

doc({
  method: 'patch',
  path: '/api/v1/unions/:id/children',
  summary: '子の並び順を変える（生年月日が不明なきょうだい用）',
  tags: ['unions'],
  params: unionIdParams,
  body: reorderChildrenSchema,
});
personRoutes.patch('/unions/:id/children', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, unionIdParams);
  const { childIds } = await parseBody(c, reorderChildrenSchema);
  const db = getDb();
  await db.transaction(async (tx) => {
    for (const [index, childId] of childIds.entries()) {
      await tx
        .update(schema.unionChildren)
        .set({ position: index })
        .where(
          and(eq(schema.unionChildren.unionId, id), eq(schema.unionChildren.childId, childId)),
        );
    }
  });
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'union_children_order',
    entityId: id,
    after: { childIds },
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});

const childRelationPatch = z.object({ relation: childRelationSchema });

doc({
  method: 'patch',
  path: '/api/v1/unions/:id/children/:childId',
  summary: '親子の種類（実子・養子・継子・里子）を直す',
  tags: ['unions'],
  params: z.object({ id: uuidSchema, childId: uuidSchema }),
  body: childRelationPatch,
});
personRoutes.patch('/unions/:id/children/:childId', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id, childId } = parseParams(c, z.object({ id: uuidSchema, childId: uuidSchema }));
  const { relation } = await parseBody(c, childRelationPatch);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.unionChildren)
    .where(and(eq(schema.unionChildren.unionId, id), eq(schema.unionChildren.childId, childId)))
    .limit(1);
  if (!before) throw notFound(errorText.parentLinkNotFound);
  const [updated] = await db
    .update(schema.unionChildren)
    .set({ relation })
    .where(eq(schema.unionChildren.id, before.id))
    .returning();
  const auditId = await recordAudit(db, user, {
    action: 'update',
    entityType: 'union_child',
    entityId: `${id}:${childId}`,
    before,
    after: updated,
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true, auditIds: [auditId] });
});

doc({
  method: 'delete',
  path: '/api/v1/unions/:id/children/:childId',
  summary: '親子関係を外す',
  tags: ['unions'],
  params: z.object({ id: uuidSchema, childId: uuidSchema }),
});
personRoutes.delete('/unions/:id/children/:childId', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id, childId } = parseParams(c, z.object({ id: uuidSchema, childId: uuidSchema }));
  const db = getDb();
  const deleted = await db
    .delete(schema.unionChildren)
    .where(and(eq(schema.unionChildren.unionId, id), eq(schema.unionChildren.childId, childId)))
    .returning();
  if (deleted.length === 0) throw notFound(errorText.parentLinkNotFound);
  const auditId = await recordAudit(db, user, {
    action: 'delete',
    entityType: 'union_child',
    entityId: `${id}:${childId}`,
    before: deleted[0],
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true, auditId });
});
