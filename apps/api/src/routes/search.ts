import { searchResultSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { parseQuery } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { searchPersons } from '../services/search.js';

const querySchema = z.object({
  q: z.string().min(1).max(80),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const searchRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/search',
  summary: '名前で人を探す（ひらがな・ローマ字・旧姓でもヒット）',
  tags: ['search'],
  query: querySchema,
  response: z.array(searchResultSchema),
});
searchRoutes.get('/search', async (c) => {
  currentUser(c);
  const { q, limit } = parseQuery(c, querySchema);
  const results = await searchPersons(getDb(), q, currentLocale(c), limit);
  return c.json(results);
});
