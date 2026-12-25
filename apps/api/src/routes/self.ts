import { chooseSelfSchema, createSelfSchema, sessionUserSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { parseBody } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { limitByUser } from '../services/rate-limit.js';
import { chooseSelf, createSelf, takenPersonIds } from '../services/self.js';

/**
 * 家系図の中の「自分」を、本人が選ぶ・外す・足す。
 * だれのつながりを変えるかは、いつもログインしている人で決める（id は受け取らない）。
 */
export const selfRoutes = new Hono<{ Variables: AppVariables }>();

const limit = (userId: string) => limitByUser(userId, 'self', 30, 300);

doc({
  method: 'get',
  path: '/api/v1/me/person/taken',
  summary: 'ほかのアカウントとつながっている人物（自分としては選べない人）',
  tags: ['me'],
  response: z.object({ personIds: z.array(z.string()) }),
});
selfRoutes.get('/me/person/taken', async (c) =>
  c.json({ personIds: await takenPersonIds(currentUser(c).id) }),
);

doc({
  method: 'put',
  path: '/api/v1/me/person',
  summary: '家系図の中の自分を選ぶ・選び直す',
  tags: ['me'],
  body: chooseSelfSchema,
  response: sessionUserSchema,
});
selfRoutes.put('/me/person', async (c) => {
  const user = currentUser(c);
  await limit(user.id);
  const { personId } = await parseBody(c, chooseSelfSchema);
  await chooseSelf(user, personId);
  return c.json({ ...user, personId });
});

doc({
  method: 'delete',
  path: '/api/v1/me/person',
  summary: '家系図の中の自分を外す（人物は消えない）',
  tags: ['me'],
  response: sessionUserSchema,
});
selfRoutes.delete('/me/person', async (c) => {
  const user = currentUser(c);
  await limit(user.id);
  await chooseSelf(user, null);
  return c.json({ ...user, personId: null });
});

doc({
  method: 'post',
  path: '/api/v1/me/person',
  summary: '自分を家系図に足して、同時につなぐ（編集者以上）',
  tags: ['me'],
  body: createSelfSchema,
  response: sessionUserSchema,
  status: 201,
});
selfRoutes.post('/me/person', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  await limit(user.id);
  const input = await parseBody(c, createSelfSchema);
  const personId = await createSelf(user, input);
  return c.json({ ...user, personId }, 201);
});
