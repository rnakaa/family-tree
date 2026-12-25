import { treePayloadSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { getDb } from '../db/index.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { buildTreePayload, treeVersion } from '../services/tree.js';

export const treeRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/tree',
  summary: '家系図の描画に必要なデータを一括で返す（ETagで304）',
  tags: ['tree'],
  response: treePayloadSchema,
});
treeRoutes.get('/tree', async (c) => {
  const user = currentUser(c);
  const db = getDb();
  const etag = await treeVersion(db, user.personId);
  c.header('Cache-Control', 'private, max-age=0, must-revalidate');
  c.header('ETag', etag);
  if (c.req.header('if-none-match') === etag) return c.body(null, 304);
  const payload = await buildTreePayload(db, { selfPersonId: user.personId });
  return c.json(payload);
});
