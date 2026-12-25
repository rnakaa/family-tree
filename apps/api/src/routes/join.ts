import { joinSchema, passphraseInputSchema, passphraseProblem } from '@family-tree/shared';
import { Hono } from 'hono';
import { getDb } from '../db/index.js';
import { badRequest } from '../errors.js';
import { parseBody } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import {
  joinWithPassphrase,
  passphraseStatus,
  setPassphrase,
  stopPassphrase,
  verifyPassphrase,
} from '../services/join.js';
import { clientIp, limitByIp } from '../services/rate-limit.js';

/** 合言葉での登録（ログイン不要）。 */
export const joinRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'post',
  path: '/api/v1/join/check',
  summary:
    '合言葉が合っているかを確かめる（次の画面へ進むためだけ。登録のときに、もう一度確かめる）',
  tags: ['join'],
  public: true,
  body: passphraseInputSchema,
});
joinRoutes.post('/join/check', async (c) => {
  await limitByIp(c, 'join', 30);
  const { passphrase } = await parseBody(c, passphraseInputSchema);
  await verifyPassphrase(passphrase, clientIp(c.req.raw.headers));
  return c.json({ ok: true });
});

doc({
  method: 'post',
  path: '/api/v1/join',
  summary: '合言葉でアカウントを作る（ログイン不要。はじめから編集者になる）',
  tags: ['join'],
  public: true,
  body: joinSchema,
  status: 201,
});
joinRoutes.post('/join', async (c) => {
  await limitByIp(c, 'join', 30);
  const input = await parseBody(c, joinSchema);
  await joinWithPassphrase(input, currentLocale(c), clientIp(c.req.raw.headers));
  return c.json({ ok: true }, 201);
});

/** 合言葉を決める・止める（オーナーだけ）。 */
export const joinAdminRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/admin/join-passphrase',
  summary: '合言葉での登録を受け付けているか（言葉そのものは、だれにも返さない）',
  tags: ['join'],
});
joinAdminRoutes.get('/admin/join-passphrase', requireRole('owner'), async (c) =>
  c.json(await passphraseStatus()),
);

doc({
  method: 'put',
  path: '/api/v1/admin/join-passphrase',
  summary: '合言葉を決める・変える（オーナー）',
  tags: ['join'],
  body: passphraseInputSchema,
});
joinAdminRoutes.put('/admin/join-passphrase', requireRole('owner'), async (c) => {
  const user = currentUser(c);
  const { passphrase } = await parseBody(c, passphraseInputSchema);
  const problem = passphraseProblem(passphrase);
  if (problem === 'short') throw badRequest(errorText.joinPassphraseShort);
  if (problem === 'simple') throw badRequest(errorText.joinPassphraseSimple);
  await setPassphrase(passphrase, user);
  // 履歴には、変えたことだけを残す。
  await recordAudit(getDb(), user, {
    action: 'update',
    entityType: 'join_passphrase',
    entityId: 'singleton',
  });
  return c.json(await passphraseStatus());
});

doc({
  method: 'delete',
  path: '/api/v1/admin/join-passphrase',
  summary: '合言葉での登録を止める（オーナー）',
  tags: ['join'],
});
joinAdminRoutes.delete('/admin/join-passphrase', requireRole('owner'), async (c) => {
  await stopPassphrase();
  await recordAudit(getDb(), currentUser(c), {
    action: 'delete',
    entityType: 'join_passphrase',
    entityId: 'singleton',
  });
  return c.json(await passphraseStatus());
});
