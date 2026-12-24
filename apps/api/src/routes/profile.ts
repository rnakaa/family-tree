import {
  burialSchema,
  contactInputSchema,
  contactPatchSchema,
  dateSortKey,
  personFactInputSchema,
  personFactPatchSchema,
  placeInputSchema,
  uuidSchema,
} from '@family-tree/shared';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { forbidden, notFound } from '../errors.js';
import { parseBody, parseParams, parseQuery } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { publishChange } from '../services/events.js';
import { geocode, geocodingEnabled } from '../services/geocode.js';
import { canSee } from '../services/persons.js';
import { localizePlace } from '../services/places.js';

export const profileRoutes = new Hono<{ Variables: AppVariables }>();
const personParams = z.object({ id: uuidSchema });

function sortOf(date: unknown): number | null {
  if (!date) return null;
  const key = dateSortKey(date as never);
  return Number.isFinite(key) ? key : null;
}

/** 閲覧者は自分のプロフィールだけ触れる（要件 5章）。 */
function assertCanEdit(user: { role: string; personId: string | null }, personId: string): void {
  if (user.role === 'viewer' && user.personId !== personId) throw forbidden();
}

doc({
  method: 'post',
  path: '/api/v1/persons/:id/contacts',
  summary: '連絡先やSNSを足す（項目ごとに公開範囲を選べる）',
  tags: ['profile'],
  params: personParams,
  body: contactInputSchema,
  status: 201,
});
profileRoutes.post('/persons/:id/contacts', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, personParams);
  assertCanEdit(user, id);
  const input = await parseBody(c, contactInputSchema);
  const [created] = await getDb()
    .insert(schema.contacts)
    .values({ id: uuidv7(), personId: id, ...input })
    .returning();
  await recordAudit(getDb(), user, {
    action: 'create',
    entityType: 'contact',
    entityId: created!.id,
    after: created,
  });
  return c.json(created, 201);
});

doc({
  method: 'delete',
  path: '/api/v1/contacts/:id',
  summary: '連絡先を消す',
  tags: ['profile'],
  params: z.object({ id: uuidSchema }),
});
profileRoutes.delete('/contacts/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const [row] = await getDb()
    .select()
    .from(schema.contacts)
    .where(eq(schema.contacts.id, id))
    .limit(1);
  if (!row || !canSee(row.visibility, user, row.personId)) throw notFound();
  assertCanEdit(user, row.personId);
  await getDb().delete(schema.contacts).where(eq(schema.contacts.id, id));
  await recordAudit(getDb(), user, {
    action: 'delete',
    entityType: 'contact',
    entityId: id,
    before: row,
  });
  return c.json({ ok: true });
});

doc({
  method: 'patch',
  path: '/api/v1/contacts/:id',
  summary: '連絡先を書き直す',
  tags: ['profile'],
  params: z.object({ id: uuidSchema }),
  body: contactPatchSchema,
});
profileRoutes.patch('/contacts/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const input = await parseBody(c, contactPatchSchema);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.contacts)
    .where(eq(schema.contacts.id, id))
    .limit(1);
  // 見えない連絡先（本人と管理者だけのもの）は、書き直して見ることもできない。
  if (!before || !canSee(before.visibility, user, before.personId)) throw notFound();
  assertCanEdit(user, before.personId);
  const [updated] = await db
    .update(schema.contacts)
    .set(input)
    .where(eq(schema.contacts.id, id))
    .returning();
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'contact',
    entityId: id,
    before,
    after: updated,
  });
  return c.json(updated);
});

doc({
  method: 'post',
  path: '/api/v1/persons/:id/facts',
  summary: '学歴・職歴・居住地などを足す',
  tags: ['profile'],
  params: personParams,
  body: personFactInputSchema,
  status: 201,
});
profileRoutes.post('/persons/:id/facts', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, personParams);
  assertCanEdit(user, id);
  const input = await parseBody(c, personFactInputSchema);
  const [created] = await getDb()
    .insert(schema.personFacts)
    .values({
      id: uuidv7(),
      personId: id,
      kind: input.kind,
      title: input.title,
      detail: input.detail ?? null,
      placeId: input.placeId ?? null,
      fromDate: input.from ?? null,
      fromSort: sortOf(input.from),
      toDate: input.to ?? null,
      toSort: sortOf(input.to),
      position: input.position ?? 0,
    })
    .returning();
  await recordAudit(getDb(), user, {
    action: 'create',
    entityType: 'person_fact',
    entityId: created!.id,
    after: created,
  });
  publishChange({ type: 'person', entityId: id, actorUserId: user.id });
  return c.json(created, 201);
});

doc({
  method: 'patch',
  path: '/api/v1/facts/:id',
  summary: '学歴・職歴・できごとを書き直す',
  tags: ['profile'],
  params: z.object({ id: uuidSchema }),
  body: personFactPatchSchema,
});
profileRoutes.patch('/facts/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const input = await parseBody(c, personFactPatchSchema);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.personFacts)
    .where(eq(schema.personFacts.id, id))
    .limit(1);
  if (!before) throw notFound();
  assertCanEdit(user, before.personId);

  const patch: Partial<typeof schema.personFacts.$inferInsert> = {};
  if (input.kind !== undefined) patch.kind = input.kind;
  if (input.title !== undefined) patch.title = input.title;
  if (input.detail !== undefined) patch.detail = input.detail ?? null;
  if (input.placeId !== undefined) patch.placeId = input.placeId ?? null;
  if (input.from !== undefined) {
    patch.fromDate = input.from ?? null;
    patch.fromSort = sortOf(input.from);
  }
  if (input.to !== undefined) {
    patch.toDate = input.to ?? null;
    patch.toSort = sortOf(input.to);
  }
  if (input.position !== undefined) patch.position = input.position;

  const [updated] = await db
    .update(schema.personFacts)
    .set(patch)
    .where(eq(schema.personFacts.id, id))
    .returning();
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'person_fact',
    entityId: id,
    before,
    after: updated,
  });
  publishChange({ type: 'person', entityId: before.personId, actorUserId: user.id });
  return c.json(updated);
});

doc({
  method: 'delete',
  path: '/api/v1/facts/:id',
  summary: '学歴・職歴などを消す',
  tags: ['profile'],
  params: z.object({ id: uuidSchema }),
});
profileRoutes.delete('/facts/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const [row] = await getDb()
    .select()
    .from(schema.personFacts)
    .where(eq(schema.personFacts.id, id))
    .limit(1);
  if (!row) throw notFound();
  assertCanEdit(user, row.personId);
  await getDb().delete(schema.personFacts).where(eq(schema.personFacts.id, id));
  await recordAudit(getDb(), user, {
    action: 'delete',
    entityType: 'person_fact',
    entityId: id,
    before: row,
  });
  return c.json({ ok: true });
});

const burialInput = burialSchema.omit({ id: true, personId: true });

doc({
  method: 'put',
  path: '/api/v1/persons/:id/burial',
  summary: '墓所（寺社名・区画・行き方）を記録する',
  tags: ['profile'],
  params: personParams,
  body: burialInput,
});
profileRoutes.put('/persons/:id/burial', requireRole('editor'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, personParams);
  const input = await parseBody(c, burialInput);
  const [saved] = await getDb()
    .insert(schema.burials)
    .values({ id: uuidv7(), personId: id, ...input })
    .onConflictDoUpdate({ target: schema.burials.personId, set: input })
    .returning();
  await recordAudit(getDb(), user, {
    action: 'update',
    entityType: 'burial',
    entityId: id,
    after: saved,
  });
  return c.json(saved);
});

doc({
  method: 'post',
  path: '/api/v1/places',
  summary: '場所を登録する（出生地・居住地・墓所で共用）',
  tags: ['profile'],
  body: placeInputSchema,
  status: 201,
});
// 閲覧者も自分の出身地を選べるように、場所の登録は全員に開けておく。
// 場所は名前と座標だけの共有データで、誰かの記録を書き換えるものではない。
profileRoutes.post('/places', requireRole('viewer'), async (c) => {
  const input = await parseBody(c, placeInputSchema);
  const locale = currentLocale(c);
  const db = getDb();

  // 同じ場所を何度も作らない。名前が同じものがあればそれを使い回す。
  // 座標や言語ごとの名前が後から分かったときだけ、その1回で埋める。
  const [existing] = await db
    .select()
    .from(schema.places)
    .where(eq(schema.places.name, input.name.trim()))
    .limit(1);
  if (existing) {
    const needsCoords = existing.lat === null && input.lat != null && input.lng != null;
    const needsNames = !existing.names && !!input.names;
    if (!needsCoords && !needsNames) return c.json(localizePlace(existing, locale), 200);
    const [filled] = await db
      .update(schema.places)
      .set({
        ...(needsCoords
          ? {
              lat: input.lat ?? null,
              lng: input.lng ?? null,
              address: input.address ?? existing.address,
            }
          : {}),
        ...(needsNames ? { names: input.names } : {}),
      })
      .where(eq(schema.places.id, existing.id))
      .returning();
    return c.json(localizePlace(filled!, locale), 200);
  }

  const [created] = await db
    .insert(schema.places)
    .values({
      id: input.id ?? uuidv7(),
      name: input.name.trim(),
      names: input.names ?? null,
      address: input.address ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
    })
    .returning();
  return c.json(localizePlace(created!, locale), 201);
});

doc({
  method: 'get',
  path: '/api/v1/places',
  summary: '登録済みの場所を探す',
  tags: ['profile'],
  query: z.object({ q: z.string().max(80).default('') }),
});
profileRoutes.get('/places', async (c) => {
  const { q } = parseQuery(c, z.object({ q: z.string().max(80).default('') }));
  const locale = currentLocale(c);
  // どの言語の名前でも見つかるようにする（英語の画面で「Tokyo」と打っても東京が出る）。
  const pattern = `%${q}%`;
  const rows = await getDb()
    .select()
    .from(schema.places)
    .where(
      q
        ? or(
            ilike(schema.places.name, pattern),
            sql`concat_ws(' ', ${schema.places.names}->>'ja', ${schema.places.names}->>'en', ${schema.places.names}->>'ru') ilike ${pattern}`,
          )
        : undefined,
    )
    .orderBy(asc(schema.places.name))
    .limit(30);
  return c.json(rows.map((row) => localizePlace(row, locale)));
});

const geocodeQuery = z.object({ q: z.string().min(2).max(120) });

doc({
  method: 'get',
  path: '/api/v1/places/search',
  summary: '地名や住所から緯度経度を引く（地図にピンを立てるため）',
  tags: ['profile'],
  query: geocodeQuery,
});
profileRoutes.get('/places/search', async (c) => {
  currentUser(c);
  const { q } = parseQuery(c, geocodeQuery);
  if (!geocodingEnabled()) return c.json({ enabled: false, results: [] });
  return c.json({ enabled: true, results: await geocode(q, currentLocale(c)) });
});

doc({
  method: 'patch',
  path: '/api/v1/persons/:id/photos',
  summary: '写真の並べ替えと代表写真の選択',
  tags: ['profile'],
  params: personParams,
  body: z.object({ photoIds: z.array(uuidSchema).max(200), avatarPhotoId: uuidSchema.nullish() }),
});
profileRoutes.patch('/persons/:id/photos', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, personParams);
  assertCanEdit(user, id);
  const input = await parseBody(
    c,
    z.object({ photoIds: z.array(uuidSchema).max(200), avatarPhotoId: uuidSchema.nullish() }),
  );
  const db = getDb();
  await db.transaction(async (tx) => {
    for (const [index, photoId] of input.photoIds.entries()) {
      await tx
        .update(schema.personPhotos)
        .set({ position: index })
        .where(and(eq(schema.personPhotos.personId, id), eq(schema.personPhotos.photoId, photoId)));
    }
    if (input.avatarPhotoId !== undefined) {
      await tx
        .update(schema.persons)
        .set({ avatarPhotoId: input.avatarPhotoId })
        .where(eq(schema.persons.id, id));
    }
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});
