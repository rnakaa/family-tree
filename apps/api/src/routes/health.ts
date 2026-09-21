import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getDb } from '../db/index.js';
import { doc } from '../openapi.js';

/** ロードバランサー用。認証不要（要件 10章）。 */
export const healthRoutes = new Hono();

doc({
  method: 'get',
  path: '/healthz',
  summary: 'プロセスが生きているか',
  tags: ['health'],
  public: true,
});
healthRoutes.get('/healthz', (c) => c.json({ status: 'ok' }));

doc({
  method: 'get',
  path: '/readyz',
  summary: 'DBに繋がり要求を受けられるか',
  tags: ['health'],
  public: true,
});
healthRoutes.get('/readyz', async (c) => {
  try {
    await getDb().execute(sql`select 1`);
    return c.json({ status: 'ready' });
  } catch {
    return c.json({ status: 'not-ready' }, 503);
  }
});
