import { catalogItem, validVariant, type WorldEffect } from '@family-tree/plaza';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth.js';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError, notFound } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { recordAudit } from './audit.js';
import { consumeItem, grantItem } from './inventory.js';

/**
 * ひろば全体にかかる効き目（rnakaa/family-tree#28）。景色チケット・お天気玉を使うとかかる。
 * 同時にかかるのは1つだけで、あとから使ったものは、前のものが終わる時刻から始まる。
 * 花火はその場だけ（効き目の順番には入らない）。
 */

export class EffectError extends ApiError {}

const table = schema.plazaWorldEffects;

/** 効き目の順番を決めるあいだ、ほかの人が同時に決めないようにする（トランザクションの終わりまで）。 */
async function lockQueue(tx: Executor): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('plaza_world_effects'))`);
}

/** まだ終わっていない効き目（いまかかっているものと順番待ち）を、始まる順に。 */
export async function upcomingEffects(
  db: Executor,
  now: Date = new Date(),
): Promise<WorldEffect[]> {
  const rows = await db
    .select({
      id: table.id,
      kind: table.kind,
      variant: table.variant,
      startsAt: table.startsAt,
      endsAt: table.endsAt,
      byId: table.activatedBy,
      byName: schema.user.name,
    })
    .from(table)
    .leftJoin(schema.user, eq(schema.user.id, table.activatedBy))
    .where(and(isNull(table.cancelledAt), gt(table.endsAt, now)))
    .orderBy(asc(table.startsAt));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as WorldEffect['kind'],
    variant: row.variant,
    by: row.byId ? { id: row.byId, name: row.byName ?? '?' } : null,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
  }));
}

/** いまかかっている効き目（なければ null）。 */
export async function activeEffect(
  db: Executor,
  now: Date = new Date(),
): Promise<WorldEffect | null> {
  const upcoming = await upcomingEffects(db, now);
  return upcoming.find((effect) => Date.parse(effect.startsAt) <= now.getTime()) ?? null;
}

export type UseResult =
  | { kind: 'fireworks' }
  | { kind: 'effect'; effect: WorldEffect; queued: boolean };

/**
 * 特別な品を1つ使う。景色・お天気は、いまかかっているもの（と順番待ち）が終わる時刻から始まる。
 * 持っていなければ 409（items_short）。選んだ景色・お天気がおかしければ 422。
 */
export async function applySpecial(
  db: Database,
  user: { id: string; name: string },
  input: { itemId: string; variant?: string | null },
  now: Date = new Date(),
): Promise<UseResult> {
  const item = catalogItem(input.itemId);
  if (item?.kind !== 'special') {
    throw new EffectError(422, 'not_special', errorText.notSpecial);
  }
  const effect = item.special.effect;
  const variant = input.variant ?? '';
  if (effect !== 'fireworks' && !validVariant(effect, variant)) {
    throw new EffectError(422, 'effect_variant', errorText.effectVariant);
  }
  return db.transaction(async (tx): Promise<UseResult> => {
    await lockQueue(tx);
    await consumeItem(tx, user.id, item.id, 1, now);
    if (effect === 'fireworks') return { kind: 'fireworks' };
    const last = (await upcomingEffects(tx, now)).at(-1);
    const startsAt = new Date(Math.max(now.getTime(), last ? Date.parse(last.endsAt) : 0));
    const endsAt = new Date(startsAt.getTime() + item.special.hours * 60 * 60 * 1000);
    const [row] = await tx
      .insert(table)
      .values({ kind: effect, variant, itemId: item.id, activatedBy: user.id, startsAt, endsAt })
      .returning({ id: table.id });
    return {
      kind: 'effect',
      effect: {
        id: row!.id,
        kind: effect,
        variant,
        by: user,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      },
      queued: startsAt.getTime() > now.getTime(),
    };
  });
}

/**
 * オーナーが効き目を取り消す。使った品は、使った人の持ち物に戻す。
 * あとに並んでいたものは繰り上がる（それぞれの長さはそのまま）。監査ログに残す。
 */
export async function cancelEffect(
  db: Database,
  actor: Pick<AuthUser, 'id' | 'name'>,
  id: string,
  now: Date = new Date(),
): Promise<void> {
  const cancelled = await db.transaction(async (tx) => {
    await lockQueue(tx);
    const [row] = await tx
      .update(table)
      .set({ cancelledAt: now, cancelledBy: actor.id })
      .where(and(eq(table.id, id), isNull(table.cancelledAt), gt(table.endsAt, now)))
      .returning();
    if (!row) throw notFound(errorText.effectNotFound);
    if (row.activatedBy) await grantItem(tx, row.activatedBy, row.itemId, 'refund', { now });
    let cursor = now.getTime();
    for (const effect of await upcomingEffects(tx, now)) {
      const start = Date.parse(effect.startsAt);
      const end = Date.parse(effect.endsAt);
      // いまかかっているもの（取り消したもの以外）は、そのまま。
      if (start <= now.getTime()) {
        cursor = end;
        continue;
      }
      if (start !== cursor) {
        await tx
          .update(table)
          .set({ startsAt: new Date(cursor), endsAt: new Date(cursor + (end - start)) })
          .where(eq(table.id, effect.id));
      }
      cursor += end - start;
    }
    return row;
  });
  await recordAudit(db, actor, {
    action: 'delete',
    entityType: 'plaza_world_effect',
    entityId: id,
    before: cancelled,
  });
}
