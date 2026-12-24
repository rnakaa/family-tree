import { and, desc, eq, like, lt, or, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { AuthUser } from '../auth.js';
import { type Database, schema } from '../db/index.js';

export interface AuditInput {
  action: 'create' | 'update' | 'delete' | 'restore' | 'revert';
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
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
