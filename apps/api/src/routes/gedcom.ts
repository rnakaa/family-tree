import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { badRequest } from '../errors.js';
import { parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { publishChange } from '../services/events.js';
import { exportGedcom, importGedcom, previewGedcom } from '../services/gedcom.js';

export const gedcomRoutes = new Hono<{ Variables: AppVariables }>();

const exportQuery = z.object({
  /** 生存者の詳細を伏せて書き出す。 */
  // z.coerce.boolean だと "false" も true になり、いつも伏せて書き出してしまう。
  privatizeLiving: z.stringbool().default(false),
});

doc({
  method: 'get',
  path: '/api/v1/export/gedcom',
  summary: 'GEDCOM形式で書き出す',
  tags: ['data'],
  query: exportQuery,
});
gedcomRoutes.get('/export/gedcom', requireRole('viewer'), async (c) => {
  const { privatizeLiving } = parseQuery(c, exportQuery);
  const text = await exportGedcom(getDb(), { privatizeLiving });
  const stamp = new Date().toISOString().slice(0, 10);
  c.header('Content-Type', 'text/plain; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="family-tree-${stamp}.ged"`);
  return c.body(text);
});

doc({
  method: 'post',
  path: '/api/v1/import/gedcom',
  summary: 'GEDCOMを読み込む（本文をそのまま送る）',
  tags: ['data'],
  query: z.object({ dryRun: z.stringbool().default(false) }),
  status: 201,
});
gedcomRoutes.post('/import/gedcom', requireRole('admin'), async (c) => {
  const user = currentUser(c);
  const { dryRun } = parseQuery(c, z.object({ dryRun: z.stringbool().default(false) }));
  const text = await c.req.text();
  if (!text.trim()) throw badRequest(errorText.gedcomEmpty);
  if (!/0\s+HEAD/i.test(text)) throw badRequest(errorText.gedcomInvalid);
  if (dryRun) return c.json(previewGedcom(text));
  const result = await importGedcom(getDb(), user, text);
  publishChange({ type: 'tree', actorUserId: user.id });
  return c.json(result, 201);
});
