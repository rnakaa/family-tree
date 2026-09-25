import { localeSchema, uuidSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { badRequest } from '../errors.js';
import { parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { kinship } from '../services/relationship.js';
import { buildTreePayload } from '../services/tree.js';

export const kinshipRoutes = new Hono<{ Variables: AppVariables }>();

const query = z.object({
  from: uuidSchema.optional(),
  to: uuidSchema,
  locale: localeSchema.optional(),
});

doc({
  method: 'get',
  path: '/api/v1/kinship',
  summary: '「あなたから見て、この人は大叔父です」の続柄',
  tags: ['tree'],
  query,
});
kinshipRoutes.get('/kinship', async (c) => {
  const user = currentUser(c);
  const { from, to, locale } = parseQuery(c, query);
  const origin = from ?? user.personId;
  if (!origin) throw badRequest(errorText.kinshipNoSelf);
  const payload = await buildTreePayload(getDb());
  return c.json({
    from: origin,
    to,
    kinship: kinship(payload, origin, to, locale ?? currentLocale(c)),
  });
});
