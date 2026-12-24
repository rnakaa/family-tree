import { createHash } from 'node:crypto';
import { sessionUserSchema, updateMeSchema } from '@family-tree/shared';
import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { auth, redeemResetCode } from '../auth.js';
import { getDb, schema } from '../db/index.js';
import { notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { clientIp, limitByIp } from '../services/rate-limit.js';

export const meRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/me',
  summary: 'ログイン中のユーザーと表示設定',
  tags: ['me'],
  response: sessionUserSchema,
});
meRoutes.get('/me', (c) => c.json(currentUser(c)));

doc({
  method: 'patch',
  path: '/api/v1/me',
  summary: '言語・テーマ・文字サイズなどを変える',
  tags: ['me'],
  body: updateMeSchema,
  response: sessionUserSchema,
});
meRoutes.patch('/me', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, updateMeSchema);
  const [updated] = await getDb()
    .update(schema.user)
    .set(input)
    .where(eq(schema.user.id, user.id))
    .returning();
  if (!updated) throw notFound();
  return c.json({ ...user, ...input });
});

doc({
  method: 'get',
  path: '/api/v1/me/sessions',
  summary: 'ログイン中の端末の一覧',
  tags: ['me'],
});
meRoutes.get('/me/sessions', async (c) => {
  const user = currentUser(c);
  const current = c.get('sessionId');
  const rows = await getDb()
    .select({
      id: schema.session.id,
      createdAt: schema.session.createdAt,
      updatedAt: schema.session.updatedAt,
      expiresAt: schema.session.expiresAt,
      ipAddress: schema.session.ipAddress,
      userAgent: schema.session.userAgent,
    })
    .from(schema.session)
    .where(eq(schema.session.userId, user.id))
    .orderBy(desc(schema.session.updatedAt));
  return c.json(rows.map((row) => ({ ...row, current: row.id === current })));
});

doc({
  method: 'delete',
  path: '/api/v1/me/sessions/:id',
  summary: '端末を個別にログアウトさせる',
  tags: ['me'],
  params: z.object({ id: z.string().min(1) }),
});
meRoutes.delete('/me/sessions/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1) }));
  await getDb()
    .delete(schema.session)
    .where(and(eq(schema.session.id, id), eq(schema.session.userId, user.id)));
  return c.json({ ok: true });
});

const codeSchema = z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/) });

doc({
  method: 'post',
  path: '/api/v1/auth-help/redeem-code',
  summary: 'メールの6桁コードから再設定トークンを受け取る',
  tags: ['auth'],
  public: true,
  body: codeSchema,
});
meRoutes.post('/auth-help/redeem-code', async (c) => {
  await limitByIp(c, 'redeem-code', 10, 300);
  const { email, code } = await parseBody(c, codeSchema);
  const token = await redeemResetCode(email, code, clientIp(c.req.raw.headers) ?? undefined);
  // 当たっていてもいなくても、応答の形は変えない。
  return c.json(token ? { ok: true, token } : { ok: false });
});

const passwordCheckSchema = z.object({ password: z.string().min(1).max(200) });

doc({
  method: 'post',
  path: '/api/v1/auth-help/password-check',
  summary: '漏洩済みパスワードかどうかを調べる（警告のみ。拒否はしない）',
  tags: ['auth'],
  public: true,
  body: passwordCheckSchema,
});
meRoutes.post('/auth-help/password-check', async (c) => {
  await limitByIp(c, 'password-check', 30);
  const { password } = await parseBody(c, passwordCheckSchema);
  // k-匿名性：先頭5文字だけを送り、パスワード本体は外に出さない。
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: AbortSignal.timeout(2500),
      headers: { 'Add-Padding': 'true' },
    });
    if (!response.ok) return c.json({ breached: false, checked: false });
    const body = await response.text();
    const hit = body.split('\n').some((line) => line.split(':')[0]?.trim() === suffix);
    return c.json({ breached: hit, checked: true });
  } catch {
    // 外に出られない環境でも登録は止めない。
    return c.json({ breached: false, checked: false });
  }
});

doc({
  method: 'post',
  path: '/api/v1/auth-help/login-delay',
  summary: '連続失敗中に必要な待ち時間（秒）',
  tags: ['auth'],
  public: true,
  body: z.object({ email: z.email() }),
});
meRoutes.post('/auth-help/login-delay', async (c) => {
  await limitByIp(c, 'login-delay', 60);
  const { email } = await parseBody(c, z.object({ email: z.email() }));
  const { loginDelaySeconds } = await import('../auth.js');
  return c.json({ waitSeconds: await loginDelaySeconds(email) });
});

export { auth };
