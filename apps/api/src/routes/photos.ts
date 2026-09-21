import { uploadUrlRequestSchema, uploadUrlResponseSchema, uuidSchema } from '@family-tree/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { enqueue } from '../services/queue.js';
import { createUploadUrl, storageKeyFor } from '../services/storage.js';

export const photoRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'post',
  path: '/api/v1/photos/upload-url',
  summary: 'S3へ直接アップロードするための署名付きURLを発行する',
  tags: ['photos'],
  body: uploadUrlRequestSchema,
  response: uploadUrlResponseSchema,
  status: 201,
});
photoRoutes.post('/photos/upload-url', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, uploadUrlRequestSchema);
  const photoId = uuidv7();
  const storageKey = storageKeyFor(photoId, input.contentType);
  const upload = await createUploadUrl(storageKey, input.contentType, input.contentLength);
  await getDb().insert(schema.photos).values({
    id: photoId,
    storageKey,
    contentType: input.contentType,
    byteSize: input.contentLength,
    uploadedByUserId: user.id,
  });
  return c.json(
    {
      photoId,
      uploadUrl: upload.url,
      storageKey,
      expiresAt: upload.expiresAt.toISOString(),
      headers: upload.headers,
    },
    201,
  );
});

const completeSchema = z.object({
  personId: uuidSchema.optional(),
  caption: z.string().max(400).optional(),
  takenYear: z.int().min(1800).max(3000).optional(),
  /** 代表写真にする。 */
  setAsAvatar: z.boolean().default(false),
});

doc({
  method: 'post',
  path: '/api/v1/photos/:id/complete',
  summary: 'アップロード完了を伝える（EXIF除去と寸法取得をWorkerに依頼）',
  tags: ['photos'],
  params: z.object({ id: uuidSchema }),
  body: completeSchema,
});
photoRoutes.post('/photos/:id/complete', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const input = await parseBody(c, completeSchema);
  const db = getDb();
  const [photo] = await db
    .select()
    .from(schema.photos)
    .where(and(eq(schema.photos.id, id), isNull(schema.photos.deletedAt)))
    .limit(1);
  if (!photo) throw notFound('その写真は見つかりません');

  await db
    .update(schema.photos)
    .set({ caption: input.caption ?? photo.caption, takenYear: input.takenYear ?? photo.takenYear })
    .where(eq(schema.photos.id, id));

  if (input.personId) {
    await db
      .insert(schema.personPhotos)
      .values({ id: uuidv7(), personId: input.personId, photoId: id })
      .onConflictDoNothing();
    if (input.setAsAvatar) {
      await db
        .update(schema.persons)
        .set({ avatarPhotoId: id })
        .where(eq(schema.persons.id, input.personId));
    }
  }
  await recordAudit(db, user, {
    action: 'create',
    entityType: 'photo',
    entityId: id,
    after: { ...input },
  });
  // 位置情報（EXIF）の除去と寸法・blurhashの取得はWorkerに回す（要件 3章・5章）。
  await enqueue('photo.process', { photoId: id });
  return c.json({ ok: true });
});
