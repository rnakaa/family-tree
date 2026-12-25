import {
  acceptInvitationSchema,
  createInvitationSchema,
  invitationSchema,
  roleAtLeast,
  uuidSchema,
} from '@family-tree/shared';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { auth, hashToken, newToken } from '../auth.js';
import { getDb, schema } from '../db/index.js';
import { env } from '../env.js';
import { ApiError, badRequest, notFound } from '../errors.js';
import { parseBody, parseParams, parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { mailTemplates } from '../services/mail.js';
import { enqueue } from '../services/queue.js';
import { limitByIp } from '../services/rate-limit.js';
import { assertLinkable } from '../services/self.js';
import { siteFamilyName } from '../services/site.js';

export const invitationRoutes = new Hono<{ Variables: AppVariables }>();

/** 招待リンクの有効期間は7日（要件 5章）。 */
const INVITE_DAYS = 7;

doc({
  method: 'post',
  path: '/api/v1/invitations',
  summary:
    '招待リンクを発行する（メール送信は任意。権限を省くと編集者。編集者が招けるのは編集者と閲覧者だけ）',
  tags: ['invitations'],
  body: createInvitationSchema,
  response: invitationSchema,
  status: 201,
});
invitationRoutes.post('/invitations', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, createInvitationSchema);
  // 自分より上の役割では招けない。編集者が招けるのは、編集者と閲覧者だけ。
  if (user.role === 'editor' && roleAtLeast(input.role, 'admin')) {
    throw badRequest(errorText.editorInvitesUpToEditor);
  }
  // オーナーを増やせるのはオーナーだけ（管理者が招待で自分をオーナーにできないように）。
  if (input.role === 'owner' && user.role !== 'owner') {
    throw badRequest(errorText.ownerOnlyAddsOwner);
  }
  // もうだれかとつながっている人や、亡くなった人の分は、招待を作るときに断る。
  if (input.personId) {
    const personId = input.personId;
    await getDb().transaction((tx) => assertLinkable(tx, '', personId));
  }
  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  const [created] = await getDb()
    .insert(schema.invitations)
    .values({
      id: uuidv7(),
      tokenHash: hashToken(token),
      email: input.email ?? null,
      role: input.role,
      personId: input.personId ?? null,
      locale: input.locale,
      invitedByUserId: user.id,
      expiresAt,
    })
    .returning();

  const url = `${env().APP_URL}/invite/${token}`;
  if (input.sendEmail && input.email) {
    const template = mailTemplates(input.locale).invitation(
      await siteFamilyName(input.locale),
      url,
      user.name ?? '',
    );
    await enqueue('mail.send', { to: input.email, ...template });
  }
  await recordAudit(getDb(), user, {
    action: 'create',
    entityType: 'invitation',
    entityId: created!.id,
    after: { email: input.email, role: input.role, personId: input.personId },
  });
  // URLはこの応答でしか返らない。DBにはハッシュしか残らない。
  const { tokenHash: _tokenHash, ...invitation } = created!;
  return c.json({ ...invitation, url }, 201);
});

doc({
  method: 'get',
  path: '/api/v1/invitations',
  summary: '未使用の招待の一覧',
  tags: ['invitations'],
  response: z.array(invitationSchema),
});
invitationRoutes.get('/invitations', requireRole('admin'), async (c) => {
  const rows = await getDb()
    .select()
    .from(schema.invitations)
    .where(and(isNull(schema.invitations.acceptedAt), isNull(schema.invitations.revokedAt)))
    .orderBy(desc(schema.invitations.createdAt));
  return c.json(rows.map(({ tokenHash: _tokenHash, ...row }) => row));
});

doc({
  method: 'delete',
  path: '/api/v1/invitations/:id',
  summary: '招待を取り消す',
  tags: ['invitations'],
  params: z.object({ id: uuidSchema }),
});
invitationRoutes.delete('/invitations/:id', requireRole('admin'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  await getDb()
    .update(schema.invitations)
    .set({ revokedAt: new Date() })
    .where(eq(schema.invitations.id, id));
  await recordAudit(getDb(), user, { action: 'delete', entityType: 'invitation', entityId: id });
  return c.json({ ok: true });
});

const lookupQuery = z.object({ token: z.string().min(16).max(200) });

doc({
  method: 'get',
  path: '/api/v1/invitations/lookup',
  summary: '招待リンクの内容を確認する（登録画面用・ログイン不要）',
  tags: ['invitations'],
  public: true,
  query: lookupQuery,
});
invitationRoutes.get('/invitations/lookup', async (c) => {
  await limitByIp(c, 'invitation', 30);
  const { token } = parseQuery(c, lookupQuery);
  const invitation = await findValidInvitation(token);
  if (!invitation) throw notFound(errorText.inviteInvalid);
  return c.json({
    email: invitation.email,
    role: invitation.role,
    personId: invitation.personId,
    locale: invitation.locale,
    familyName: await siteFamilyName(currentLocale(c)),
    expiresAt: invitation.expiresAt,
  });
});

doc({
  method: 'post',
  path: '/api/v1/invitations/accept',
  summary: '招待からアカウントを作る（ログイン不要）',
  tags: ['invitations'],
  public: true,
  body: acceptInvitationSchema,
  status: 201,
});
invitationRoutes.post('/invitations/accept', async (c) => {
  await limitByIp(c, 'invitation', 30);
  const input = await parseBody(c, acceptInvitationSchema);
  const invitation = await findValidInvitation(input.token);
  if (!invitation) throw badRequest(errorText.inviteInvalid);
  if (invitation.email && invitation.email.toLowerCase() !== input.email.toLowerCase()) {
    throw badRequest(errorText.inviteEmailMismatch);
  }

  // アカウントの言語は、招待を受けたときに見ていた画面の言語にする（招待した人が選んだ言語より、
  // 本人がいま読んでいる言語を優先する）。
  const locale = currentLocale(c);
  // HTTPの /sign-up は塞いであるので、招待を確認したこのサーバー側の経路だけがユーザーを作れる。
  // 先に招待を「使った」にしてから作る。同じリンクを同時に2回送っても、作れるのは1人だけ。
  const [claimed] = await getDb()
    .update(schema.invitations)
    .set({ acceptedAt: new Date() })
    .where(
      and(
        eq(schema.invitations.id, invitation.id),
        isNull(schema.invitations.acceptedAt),
        isNull(schema.invitations.revokedAt),
      ),
    )
    .returning({ id: schema.invitations.id });
  if (!claimed) throw badRequest(errorText.inviteInvalid);

  const result = await auth.api
    .signUpEmail({
      body: { email: input.email, password: input.password, name: input.name, locale },
    })
    .catch(async (error: unknown) => {
      // 作れなかったら、招待はまだ使えるままにする。
      await getDb()
        .update(schema.invitations)
        .set({ acceptedAt: null })
        .where(eq(schema.invitations.id, invitation.id));
      const code = (error as { body?: { code?: string } }).body?.code ?? '';
      if (code.startsWith('USER_ALREADY_EXISTS')) throw badRequest(errorText.inviteEmailTaken);
      throw error;
    });

  await getDb()
    .update(schema.invitations)
    .set({ acceptedByUserId: result.user.id })
    .where(eq(schema.invitations.id, invitation.id));
  await getDb()
    .update(schema.user)
    .set({ role: invitation.role, locale })
    .where(eq(schema.user.id, result.user.id));
  const { personId } = invitation;
  if (personId) {
    // 招待のあとで、ほかの人がその人物を選んでいたら、つながないで登録だけすませる（あとで自分で選べる）。
    await getDb()
      .transaction(async (tx) => {
        await assertLinkable(tx, result.user.id, personId);
        await tx.update(schema.user).set({ personId }).where(eq(schema.user.id, result.user.id));
      })
      .catch((error: unknown) => {
        if (!(error instanceof ApiError)) throw error;
      });
  }

  return c.json({ ok: true, email: input.email }, 201);
});

async function findValidInvitation(token: string) {
  const [row] = await getDb()
    .select()
    .from(schema.invitations)
    .where(
      and(
        eq(schema.invitations.tokenHash, hashToken(token)),
        isNull(schema.invitations.acceptedAt),
        isNull(schema.invitations.revokedAt),
        gt(schema.invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}
