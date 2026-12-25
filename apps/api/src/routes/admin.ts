import { defaultEconomyConfig, economyConfigLimits, WALLET_MAX } from '@family-tree/plaza';
import { auditEntrySchema, localeSchema, roleSchema, uuidSchema } from '@family-tree/shared';
import { desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { createResetLink } from '../auth.js';
import { type Database, getDb, schema } from '../db/index.js';
import { badRequest, forbidden, notFound } from '../errors.js';
import { parseBody, parseParams, parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { listAudit, recordAudit, redactAudit } from '../services/audit.js';
import { adjustCoins } from '../services/coins.js';
import {
  economyConfig,
  economyConfigSchema,
  saveEconomyConfig,
} from '../services/economy-config.js';
import { economyReport } from '../services/economy-report.js';
import { publishChange } from '../services/events.js';
import { adjustItems } from '../services/inventory.js';
import { searchTextFor } from '../services/persons.js';
import { enqueue } from '../services/queue.js';
import { assertLinkable, lockLink } from '../services/self.js';
import { refundGiftsTo } from '../services/wardrobe.js';

export const adminRoutes = new Hono<{ Variables: AppVariables }>();

/** オーナーのアカウントに触れるのはオーナーだけ（管理者が再設定リンクで乗っ取れないように）。 */
function assertMayManage(actor: { role: string }, target: { role: string }): void {
  if (target.role === 'owner' && actor.role !== 'owner') {
    throw forbidden(errorText.ownerProtected);
  }
}

doc({
  method: 'get',
  path: '/api/v1/settings',
  summary: '一族の設定（表示名・アクセント色・起点）',
  tags: ['admin'],
});
adminRoutes.get('/settings', async (c) => {
  const [row] = await getDb().select().from(schema.appSettings).limit(1);
  return c.json(row ?? null);
});

const settingsInput = z.object({
  familyName: z.string().min(1).max(80).optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  rootPersonId: uuidSchema.nullish(),
  defaultLocale: localeSchema.optional(),
});

doc({
  method: 'patch',
  path: '/api/v1/settings',
  summary: '一族の設定を変える（オーナー）',
  tags: ['admin'],
  body: settingsInput,
});
adminRoutes.patch('/settings', requireRole('owner'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, settingsInput);
  const db = getDb();
  const [updated] = await db
    .insert(schema.appSettings)
    .values({ id: 'singleton', ...input })
    .onConflictDoUpdate({ target: schema.appSettings.id, set: input })
    .returning();
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'settings',
    entityId: 'singleton',
    after: input,
  });
  return c.json(updated);
});

doc({ method: 'get', path: '/api/v1/admin/users', summary: 'ユーザーの一覧', tags: ['admin'] });
adminRoutes.get('/admin/users', requireRole('admin'), async (c) => {
  const rows = await getDb()
    .select({
      id: schema.user.id,
      email: schema.user.email,
      name: schema.user.name,
      role: schema.user.role,
      personId: schema.user.personId,
      locale: schema.user.locale,
      createdAt: schema.user.createdAt,
      disabledAt: schema.user.disabledAt,
    })
    .from(schema.user)
    .orderBy(desc(schema.user.createdAt));
  return c.json(rows);
});

const userPatch = z.object({
  role: roleSchema.optional(),
  personId: uuidSchema.nullish(),
  disabled: z.boolean().optional(),
});

doc({
  method: 'patch',
  path: '/api/v1/admin/users/:id',
  summary: '権限や家系図上の紐づけを変える',
  tags: ['admin'],
  params: z.object({ id: z.string().min(1) }),
  body: userPatch,
});
adminRoutes.patch('/admin/users/:id', requireRole('admin'), async (c) => {
  const actor = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1) }));
  const input = await parseBody(c, userPatch);
  // オーナーを作れるのはオーナーだけ。自分の権限は下げられない。
  if (input.role === 'owner' && actor.role !== 'owner')
    throw badRequest(errorText.ownerOnlyAddsOwner);
  if (id === actor.id && input.role && input.role !== actor.role) {
    throw badRequest(errorText.ownRole);
  }
  if (id === actor.id && input.disabled) throw badRequest(errorText.ownRole);
  const [target] = await getDb()
    .select({ role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1);
  if (!target) throw notFound();
  assertMayManage(actor, target);
  const patch: Record<string, unknown> = {};
  if (input.role) patch.role = input.role;
  if (input.personId !== undefined) patch.personId = input.personId;
  if (input.disabled !== undefined) patch.disabledAt = input.disabled ? new Date() : null;
  const linkedBefore = await getDb().transaction(async (tx) => {
    const before = await lockLink(tx, id);
    // 本人が選ぶときと、同じ決まりにする（1人の人物につながるアカウントは1つだけ）。
    if (input.personId && input.personId !== before) await assertLinkable(tx, id, input.personId);
    if (Object.keys(patch).length > 0)
      await tx.update(schema.user).set(patch).where(eq(schema.user.id, id));
    return before;
  });
  if (input.disabled) {
    await getDb().delete(schema.session).where(eq(schema.session.userId, id));
    // 止めた人あての、まだ開けられていない「買った贈り物」は、贈った人にコインを返す（#26）。
    await refundGiftsTo(getDb(), id);
  }
  await recordAudit(getDb(), actor, {
    action: 'update',
    entityType: 'user',
    entityId: id,
    before: input.personId === undefined ? undefined : { personId: linkedBefore },
    after: patch,
  });
  return c.json({ ok: true });
});

doc({
  method: 'post',
  path: '/api/v1/admin/users/:id/reset-link',
  summary: '再設定リンクを発行して手渡す（メールが届かない人向け）',
  tags: ['admin'],
  params: z.object({ id: z.string().min(1) }),
});
adminRoutes.post('/admin/users/:id/reset-link', requireRole('admin'), async (c) => {
  const actor = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1) }));
  const [target] = await getDb().select().from(schema.user).where(eq(schema.user.id, id)).limit(1);
  if (!target) throw notFound();
  assertMayManage(actor, target);
  const url = await createResetLink(target.email);
  if (!url) throw badRequest(errorText.resetLinkFailed);
  await recordAudit(getDb(), actor, {
    action: 'update',
    entityType: 'user_reset_link',
    entityId: id,
  });
  return c.json({ url, expiresInMinutes: 30 });
});

const coinAdjust = z.object({
  delta: z.int().min(-WALLET_MAX).max(WALLET_MAX),
  /** なぜ増やす（減らす）か。台帳と監査ログに残る。 */
  note: z.string().max(200).default(''),
});

doc({
  method: 'post',
  path: '/api/v1/admin/users/:id/coins',
  summary: 'ひろばのコインを手で足す・引く（オーナー。台帳と監査ログに残る）',
  tags: ['admin'],
  params: z.object({ id: z.string().min(1) }),
  body: coinAdjust,
});
adminRoutes.post('/admin/users/:id/coins', requireRole('owner'), async (c) => {
  const actor = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1) }));
  const input = await parseBody(c, coinAdjust);
  if (input.delta === 0) throw badRequest(errorText.coinAdjust);
  const [target] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1);
  if (!target) throw notFound(errorText.memberNotFound);
  const change = await adjustCoins(getDb(), actor, id, input.delta, input.note);
  return c.json({ balance: change.balance, delta: change.delta });
});

const itemAdjust = z.object({
  itemId: z.string().min(1).max(64),
  /** 足す数（マイナスで引く）。 */
  delta: z.int().min(-999).max(999),
  /** なぜ足す（引く）か。監査ログに残る。 */
  note: z.string().max(200).default(''),
});

doc({
  method: 'post',
  path: '/api/v1/admin/users/:id/items',
  summary: 'ひろばの品物を手で足す・引く（オーナー。監査ログに残る、#30）',
  tags: ['admin'],
  params: z.object({ id: z.string().min(1) }),
  body: itemAdjust,
});
adminRoutes.post('/admin/users/:id/items', requireRole('owner'), async (c) => {
  const actor = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1) }));
  const input = await parseBody(c, itemAdjust);
  const [target] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1);
  if (!target) throw notFound(errorText.memberNotFound);
  return c.json(await adjustItems(getDb(), actor, id, input.itemId, input.delta, input.note));
});

doc({
  method: 'get',
  path: '/api/v1/admin/plaza/economy',
  summary:
    'ひろばの経済の様子（#30）：出回っているコイン・30日の出入り・残高の中央値と上位・レア度ごとの品・大きな出入りと、いまの設定',
  tags: ['admin'],
});
adminRoutes.get('/admin/plaza/economy', requireRole('admin'), async (c) => {
  const db = getDb();
  const [report, config] = await Promise.all([economyReport(db), economyConfig(db)]);
  return c.json({ report, config, defaults: defaultEconomyConfig, limits: economyConfigLimits });
});

doc({
  method: 'put',
  path: '/api/v1/admin/plaza/config',
  summary: 'ひろばの報酬・1日の上限・値段の倍率を変える（オーナー。監査ログに残る、#30）',
  tags: ['admin'],
  body: economyConfigSchema,
});
adminRoutes.put('/admin/plaza/config', requireRole('owner'), async (c) => {
  const actor = currentUser(c);
  const input = await parseBody(c, economyConfigSchema);
  return c.json({ config: await saveEconomyConfig(getDb(), actor, input) });
});

const auditQuery = z.object({
  entityType: z.string().max(40).optional(),
  entityId: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

doc({
  method: 'get',
  path: '/api/v1/audit',
  summary: '変更履歴を見る',
  tags: ['admin'],
  query: auditQuery,
  response: z.array(auditEntrySchema),
});
adminRoutes.get('/audit', requireRole('editor'), async (c) => {
  const query = parseQuery(c, auditQuery);
  return c.json(redactAudit(await listAudit(getDb(), query), currentUser(c)));
});

/** 書き戻さない列。版や時刻は、戻した時点のものにする。 */
const notRestored = new Set(['id', 'version', 'createdAt', 'updatedAt', 'deletedAt', 'searchText']);

/**
 * 1件の変更を書き戻す。その変更で変わった項目だけを戻すので、
 * あとから直した別の項目は消えない。
 */
async function revertEntry(
  db: Database,
  entry: typeof schema.auditLog.$inferSelect,
  before: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (entry.entityType === 'union_child') {
    const link = before as typeof schema.unionChildren.$inferSelect;
    const values = {
      unionId: link.unionId,
      childId: link.childId,
      relation: link.relation,
      position: link.position,
    };
    await db
      .insert(schema.unionChildren)
      .values({ id: uuidv7(), ...values })
      .onConflictDoUpdate({
        target: [schema.unionChildren.unionId, schema.unionChildren.childId],
        set: { relation: link.relation },
      });
    return values;
  }
  if (entry.entityType !== 'person' && entry.entityType !== 'union')
    throw badRequest(errorText.notRevertible);

  const after = (entry.after ?? {}) as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  if (entry.action === 'delete') values.deletedAt = null;
  else
    for (const [key, value] of Object.entries(before))
      if (!notRestored.has(key) && JSON.stringify(value) !== JSON.stringify(after[key]))
        values[key] = value;

  const table = entry.entityType === 'person' ? schema.persons : schema.unions;
  const [row] = await db
    .update(table)
    .set({ ...values, version: sql`${table.version} + 1` } as never)
    .where(eq(table.id, entry.entityId))
    .returning();
  // 名前を戻したら、検索に使う読みも合わせ直す。
  if (row && entry.entityType === 'person')
    await db
      .update(schema.persons)
      .set({ searchText: searchTextFor(row as typeof schema.persons.$inferSelect) })
      .where(eq(schema.persons.id, entry.entityId));
  return values;
}

doc({
  method: 'post',
  path: '/api/v1/audit/:id/revert',
  summary: '変更を元に戻す',
  tags: ['admin'],
  params: z.object({ id: uuidSchema }),
});
adminRoutes.post('/audit/:id/revert', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const db = getDb();
  const [entry] = await db
    .select()
    .from(schema.auditLog)
    .where(eq(schema.auditLog.id, id))
    .limit(1);
  if (!entry) throw notFound(errorText.historyNotFound);
  if (entry.revertedAt) throw badRequest(errorText.alreadyReverted);
  const before = entry.before as Record<string, unknown> | null;
  if (!before) throw badRequest(errorText.revertMissing);
  await db.transaction(async (tx) => {
    const inner = tx as unknown as Database;
    const values = await revertEntry(inner, entry, before);
    await inner
      .update(schema.auditLog)
      .set({ revertedAt: new Date(), revertedByUserId: user.id })
      .where(eq(schema.auditLog.id, id));
    await recordAudit(inner, user, {
      action: 'revert',
      entityType: entry.entityType,
      entityId: entry.entityId,
      after: values,
    });
  });
  publishChange({ type: 'tree', entityId: entry.entityId, actorUserId: user.id });
  return c.json({ ok: true });
});

doc({
  method: 'post',
  path: '/api/v1/admin/backup',
  summary: 'いますぐバックアップを取る',
  tags: ['admin'],
});
adminRoutes.post('/admin/backup', requireRole('owner'), async (c) => {
  await enqueue('backup.run', {});
  return c.json({ ok: true, queued: true });
});

doc({
  method: 'get',
  path: '/api/v1/admin/status',
  summary: '最後のバックアップ日時とデータ量',
  tags: ['admin'],
});
adminRoutes.get('/admin/status', requireRole('admin'), async (c) => {
  const db = getDb();
  const [settings] = await db.select().from(schema.appSettings).limit(1);
  const [counts] = await db.execute<{
    persons: number;
    unions: number;
    photos: number;
    answers: number;
    users: number;
    db_bytes: number;
  }>(sql`
    select
      (select count(*)::int from persons where deleted_at is null) as persons,
      (select count(*)::int from unions where deleted_at is null) as unions,
      (select count(*)::int from photos where deleted_at is null) as photos,
      (select count(*)::int from answers where deleted_at is null) as answers,
      (select count(*)::int from "user") as users,
      pg_database_size(current_database())::bigint as db_bytes
  `);
  return c.json({
    lastBackupAt: settings?.lastBackupAt ?? null,
    lastBackupBytes: settings?.lastBackupBytes ?? null,
    counts,
  });
});
