import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { parseBody, parseParams } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';

/**
 * 案内ツアーの進み具合（rnakaa/family-tree#18）。ツアーの中身は画面が持ち、ここは覚えるだけ。
 */
export const onboardingRoutes = new Hono<{ Variables: AppVariables }>();

const tourParams = z.object({ tourId: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/) });

export const tourUpdateSchema = z.object({
  version: z.int().min(1).max(1000),
  /** いまの手順。 */
  step: z.string().max(64).nullish(),
  /**
   * active: 進めている（step を覚える）／ completed: 最後まで見た ／ dismissed: もう出さない ／
   * reset: 最初からやり直す（設定の「案内をもう一度見る」）。
   */
  status: z.enum(['active', 'completed', 'dismissed', 'reset']).default('active'),
});

export interface TourProgress {
  version: number;
  step: string | null;
  completedAt: string | null;
  dismissedAt: string | null;
}

doc({
  method: 'get',
  path: '/api/v1/me/onboarding',
  summary: '案内ツアーの進み具合',
  tags: ['me'],
});
onboardingRoutes.get('/me/onboarding', async (c) => {
  const user = currentUser(c);
  const rows = await getDb()
    .select()
    .from(schema.userOnboarding)
    .where(eq(schema.userOnboarding.userId, user.id));
  const tours: Record<string, TourProgress> = {};
  for (const row of rows) {
    tours[row.tourId] = {
      version: row.version,
      step: row.step,
      completedAt: row.completedAt?.toISOString() ?? null,
      dismissedAt: row.dismissedAt?.toISOString() ?? null,
    };
  }
  return c.json({ tours });
});

doc({
  method: 'put',
  path: '/api/v1/me/onboarding/{tourId}',
  summary: '案内ツアーの進み具合を覚える',
  tags: ['me'],
  body: tourUpdateSchema,
});
onboardingRoutes.put('/me/onboarding/:tourId', async (c) => {
  const user = currentUser(c);
  const { tourId } = parseParams(c, tourParams);
  const input = await parseBody(c, tourUpdateSchema);
  const now = new Date();
  const table = schema.userOnboarding;
  // 版が上がった（ツアーの中身を新しくした）ときは、前の版の「終わった」「やめた」を持ち越さない。
  const newer = sql`excluded.version > ${table.version}`;
  const keep = (column: typeof table.completedAt | typeof table.dismissedAt) =>
    sql`case when ${newer} then null else ${column} end`;
  // 「進めている」の知らせは、「終わった」より後に届くことがある。そのときに終わった印を消さないよう、
  // 印を消すのは「やり直し」と、版が上がったときだけにする。
  const set =
    input.status === 'reset'
      ? { version: input.version, step: null, completedAt: null, dismissedAt: null, updatedAt: now }
      : input.status === 'completed'
        ? {
            version: input.version,
            completedAt: now,
            dismissedAt: keep(table.dismissedAt),
            updatedAt: now,
          }
        : input.status === 'dismissed'
          ? {
              version: input.version,
              dismissedAt: now,
              completedAt: keep(table.completedAt),
              updatedAt: now,
            }
          : {
              version: sql`greatest(${table.version}, excluded.version)`,
              step: input.step ?? null,
              completedAt: keep(table.completedAt),
              dismissedAt: keep(table.dismissedAt),
              updatedAt: now,
            };
  const db = getDb();
  await db
    .insert(table)
    .values({
      userId: user.id,
      tourId,
      version: input.version,
      step: input.status === 'reset' ? null : (input.step ?? null),
      completedAt: input.status === 'completed' ? now : null,
      dismissedAt: input.status === 'dismissed' ? now : null,
    })
    .onConflictDoUpdate({ target: [table.userId, table.tourId], set });
  const [row] = await db
    .select()
    .from(schema.userOnboarding)
    .where(and(eq(schema.userOnboarding.userId, user.id), eq(schema.userOnboarding.tourId, tourId)))
    .limit(1);
  return c.json({
    tourId,
    version: row!.version,
    step: row!.step,
    completedAt: row!.completedAt?.toISOString() ?? null,
    dismissedAt: row!.dismissedAt?.toISOString() ?? null,
  });
});
