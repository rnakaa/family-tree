import { type Role, roleAtLeast, type Visibility } from '@family-tree/shared';
import { and, desc, eq, like, lt, or, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';
import { canSee } from './persons.js';

export interface AuditInput {
  action: 'create' | 'update' | 'delete' | 'restore' | 'revert';
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

/** `collectAudits` の間に残した履歴の行き先。 */
const collectors = new WeakMap<Database, string[]>();

/**
 * トランザクションの中で残した履歴のIDを集める。
 * 1つの操作がいくつもの記録を変えるとき、画面の「元に戻す」がまとめて戻せるように返す。
 */
export async function collectAudits(
  tx: Database,
  work: (tx: Database) => Promise<unknown>,
): Promise<string[]> {
  const ids: string[] = [];
  collectors.set(tx, ids);
  try {
    await work(tx);
  } finally {
    collectors.delete(tx);
  }
  return ids;
}

/** 誰がいつ何を変えたかを残す（要件 5章）。元に戻すのは before を書き戻すだけで済む。 */
export async function recordAudit(
  db: Database,
  user: Pick<AuthUser, 'id' | 'name'> | null,
  input: AuditInput,
): Promise<string> {
  const id = uuidv7();
  await db.insert(schema.auditLog).values({
    id,
    userId: user?.id ?? null,
    userName: user?.name ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: (input.before ?? null) as never,
    after: (input.after ?? null) as never,
  });
  collectors.get(db)?.push(id);
  return id;
}

export async function listAudit(
  db: Database,
  options: { entityType?: string; entityId?: string; limit: number; before?: Date },
) {
  const conditions = [];
  if (options.entityType) conditions.push(eq(schema.auditLog.entityType, options.entityType));
  if (options.entityId) conditions.push(eq(schema.auditLog.entityId, options.entityId));
  // 人物の履歴には、その人の夫婦と親子のつながりの変更も並べる（つながりも元に戻せるように）。
  if (options.entityType === 'person' && options.entityId) {
    const id = options.entityId;
    conditions.length = 0;
    conditions.push(
      or(
        and(eq(schema.auditLog.entityType, 'person'), eq(schema.auditLog.entityId, id)),
        and(
          eq(schema.auditLog.entityType, 'union_child'),
          like(schema.auditLog.entityId, `%:${id}`),
        ),
        and(
          eq(schema.auditLog.entityType, 'union'),
          sql`coalesce(${schema.auditLog.after}, ${schema.auditLog.before}) ->> 'partnerAId' = ${id}
            or coalesce(${schema.auditLog.after}, ${schema.auditLog.before}) ->> 'partnerBId' = ${id}`,
        ),
      ),
    );
  }
  if (options.before) conditions.push(lt(schema.auditLog.createdAt, options.before));
  return db
    .select()
    .from(schema.auditLog)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(options.limit);
}

/** 中身を管理者だけに見せる記録（招待先のメールアドレスや、アカウントの権限）。 */
const adminOnly = new Set(['invitation', 'user', 'user_reset_link', 'settings', 'join_passphrase']);

/**
 * 履歴から、その人の画面では見えないものを伏せる。
 * 連絡先は項目ごとに公開範囲があり、変更の記録にも中身が残っているため。
 */
export function redactAudit<T extends { entityType: string; before: unknown; after: unknown }>(
  rows: T[],
  viewer: { role: Role; personId: string | null },
): T[] {
  if (roleAtLeast(viewer.role, 'admin')) return rows;
  return rows.map((row) => {
    const hidden =
      adminOnly.has(row.entityType) ||
      (row.entityType === 'contact' &&
        [row.before, row.after].some((side) => {
          const contact = side as { visibility?: Visibility; personId?: string } | null;
          return (
            !!contact && !canSee(contact.visibility ?? 'private', viewer, contact.personId ?? '')
          );
        }));
    return hidden ? { ...row, before: null, after: null } : row;
  });
}

/** 変更前と変更後の差分だけを抜き出す。監査ログを読みやすくするため。 */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(after)) {
    if (JSON.stringify(before[key]) === JSON.stringify(value)) continue;
    changedBefore[key] = before[key];
    changedAfter[key] = value;
  }
  return { before: changedBefore, after: changedAfter };
}
