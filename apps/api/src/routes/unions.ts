import { createUnionSchema, dateSortKey, updateUnionSchema, uuidSchema } from '@family-tree/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { conflict, notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { publishChange } from '../services/events.js';
import { createUnionRow, deleteUnionRow } from '../services/persons.js';

const idParams = z.object({ id: uuidSchema });

function sortValue(date: { year: number } | null | undefined): number | null {
  if (!date) return null;
  const key = dateSortKey(date as never);
  return Number.isFinite(key) ? key : null;
}

export const unionRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'post',
  path: '/api/v1/unions',
  summary: '夫婦（家族単位）を作る',
  tags: ['unions'],
  body: createUnionSchema,
  status: 201,
});
unionRoutes.post('/unions', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, createUnionSchema);
  const union = await createUnionRow(getDb(), user, input);
  publishChange({ type: 'tree', entityId: union.id, actorUserId: user.id });
  return c.json(union, 201);
});

doc({
  method: 'patch',
  path: '/api/v1/unions/:id',
  summary: '婚姻日・離婚などを更新する',
  tags: ['unions'],
  params: idParams,
  body: updateUnionSchema,
});
unionRoutes.patch('/unions/:id', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  const input = await parseBody(c, updateUnionSchema);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.unions)
    .where(and(eq(schema.unions.id, id), isNull(schema.unions.deletedAt)))
    .limit(1);
  if (!before) throw notFound(errorText.unionNotFound);
  if (before.version !== input.version) throw conflict();
  const { version, ...patch } = input;
  const [updated] = await db
    .update(schema.unions)
    .set({
      ...patch,
      startSort: patch.startDate !== undefined ? sortValue(patch.startDate) : before.startSort,
      endSort: patch.endDate !== undefined ? sortValue(patch.endDate) : before.endSort,
      version: before.version + 1,
    })
    .where(and(eq(schema.unions.id, id), eq(schema.unions.version, version)))
    .returning();
  if (!updated) throw conflict();
  const auditId = await recordAudit(db, user, {
    action: 'update',
    entityType: 'union',
    entityId: id,
    before,
    after: updated,
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ...updated, auditIds: [auditId] });
});

doc({
  method: 'delete',
  path: '/api/v1/unions/:id',
  summary: '夫婦の記録を削除する（論理削除）',
  tags: ['unions'],
  params: idParams,
});
unionRoutes.delete('/unions/:id', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, idParams);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.unions)
    .where(and(eq(schema.unions.id, id), isNull(schema.unions.deletedAt)))
    .limit(1);
  if (!before) throw notFound(errorText.unionNotFound);
  const auditId = await deleteUnionRow(db, user, before);
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true, auditId });
});
