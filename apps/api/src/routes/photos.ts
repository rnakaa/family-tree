import { uploadUrlRequestSchema, uploadUrlResponseSchema, uuidSchema } from '@family-tree/shared';
import { encode as encodeBlurhash } from 'blurhash';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import sharp from 'sharp';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { getDb, schema } from '../db/index.js';
import { useLocalMedia } from '../env.js';
import { badRequest, forbidden, notFound } from '../errors.js';
import { parseBody, parseParams } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { recordAudit } from '../services/audit.js';
import { cleanPhoto } from '../services/clean-photo.js';
import { publishChange } from '../services/events.js';
import { putLocalObject, renderLocalImage, verifyMediaSignature } from '../services/local-media.js';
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
  const upload = await createUploadUrl(
    storageKey,
    input.contentType,
    input.contentLength,
    600,
    photoId,
  );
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
  if (!photo) throw notFound(errorText.photoNotFound);
  // 閲覧者は、自分が上げた写真を、自分のページにだけ載せられる（要件 5章）。
  if (user.role === 'viewer') {
    if (photo.uploadedByUserId !== user.id) throw forbidden();
    if (input.personId && input.personId !== user.personId) throw forbidden();
  }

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

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

doc({
  method: 'put',
  path: '/api/v1/photos/:id/raw',
  summary: '写真の中身を受け取る（S3を用意しない手元用）',
  tags: ['photos'],
  params: z.object({ id: uuidSchema }),
});
photoRoutes.put('/photos/:id/raw', requireRole('viewer'), async (c) => {
  if (!useLocalMedia()) throw notFound();
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const db = getDb();
  const [photo] = await db.select().from(schema.photos).where(eq(schema.photos.id, id)).limit(1);
  if (!photo) throw notFound(errorText.photoSlotNotFound);
  if (photo.uploadedByUserId !== currentUser(c).id) throw forbidden();

  const body = Buffer.from(await c.req.arrayBuffer());
  if (body.byteLength === 0) throw badRequest(errorText.imageEmpty);
  if (body.byteLength > MAX_UPLOAD_BYTES) throw badRequest(errorText.imageTooLarge);

  // 位置情報（EXIF）はここで落とす。ワーカーを待たずに済むので、
  // 手元では「上げた瞬間から安全」になる（要件 5章）。
  const cleaned = await cleanPhoto(body).catch(() => null);
  if (!cleaned) throw badRequest(errorText.imageUnreadable);

  const small = await sharp(cleaned.data)
    .raw()
    .ensureAlpha()
    .resize(32, 32, { fit: 'inside' })
    .toBuffer({ resolveWithObject: true });
  const blurhash = encodeBlurhash(
    new Uint8ClampedArray(small.data),
    small.info.width,
    small.info.height,
    4,
    3,
  );

  await putLocalObject(photo.storageKey, cleaned.data);
  await db
    .update(schema.photos)
    .set({
      width: cleaned.info.width,
      height: cleaned.info.height,
      byteSize: cleaned.data.byteLength,
      blurhash,
      processed: true,
    })
    .where(eq(schema.photos.id, id));

  return c.json({ ok: true, width: cleaned.info.width, height: cleaned.info.height });
});

doc({
  method: 'get',
  path: '/api/v1/media',
  summary: '写真を返す（S3を用意しない手元用。署名と期限を確認する）',
  tags: ['photos'],
  query: z.object({
    key: z.string(),
    w: z.string(),
    h: z.string(),
    exp: z.string(),
    sig: z.string(),
  }),
});
photoRoutes.get('/media', async (c) => {
  if (!useLocalMedia()) throw notFound();
  const params = new URL(c.req.url).searchParams;
  // 署名と期限を確かめる。URLが他人に渡っても、時間が経てば開けない。
  if (!verifyMediaSignature(params)) throw notFound();

  const key = params.get('key');
  if (!key) throw notFound();
  const cropRaw = params.get('crop');
  const crop = cropRaw
    ? (() => {
        const [x, y, w, h] = cropRaw.split(',').map(Number);
        return [x, y, w, h].every((v) => Number.isFinite(v))
          ? { x: x!, y: y!, w: w!, h: h! }
          : undefined;
      })()
    : undefined;

  const image = await renderLocalImage(key, {
    width: Number(params.get('w') ?? 256),
    height: Number(params.get('h') ?? 256),
    fill: params.get('fill') === '1',
    desaturate: params.get('sat') === '1',
    crop,
  });
  if (!image) throw notFound(errorText.photoNotFound);

  c.header('Content-Type', 'image/webp');
  c.header('Cache-Control', 'private, max-age=3600');
  return c.body(image as unknown as ArrayBuffer);
});

const photoPatchSchema = z.object({
  caption: z.string().max(400).nullish(),
  takenYear: z.int().min(1800).max(3000).nullish(),
});

/**
 * 写真を直せるのは編集者以上か、その写真が載っている本人（閲覧者は自分だけ、要件 5章）。
 */
async function assertCanEditPhoto(
  user: { role: string; personId: string | null },
  photoId: string,
): Promise<void> {
  if (user.role !== 'viewer') return;
  if (!user.personId) throw forbidden();
  const [link] = await getDb()
    .select({ id: schema.personPhotos.id })
    .from(schema.personPhotos)
    .where(
      and(
        eq(schema.personPhotos.photoId, photoId),
        eq(schema.personPhotos.personId, user.personId),
      ),
    )
    .limit(1);
  if (!link) throw forbidden();
}

doc({
  method: 'patch',
  path: '/api/v1/photos/:id',
  summary: '写真の説明と撮影年を書き直す',
  tags: ['photos'],
  params: z.object({ id: uuidSchema }),
  body: photoPatchSchema,
});
photoRoutes.patch('/photos/:id', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  const input = await parseBody(c, photoPatchSchema);
  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.photos)
    .where(and(eq(schema.photos.id, id), isNull(schema.photos.deletedAt)))
    .limit(1);
  if (!before) throw notFound(errorText.photoNotFound);
  await assertCanEditPhoto(user, id);

  const patch: Partial<typeof schema.photos.$inferInsert> = {};
  if (input.caption !== undefined) patch.caption = input.caption?.trim() || null;
  if (input.takenYear !== undefined) patch.takenYear = input.takenYear ?? null;
  const [updated] = await db
    .update(schema.photos)
    .set(patch)
    .where(eq(schema.photos.id, id))
    .returning();
  await recordAudit(db, user, {
    action: 'update',
    entityType: 'photo',
    entityId: id,
    before: { caption: before.caption, takenYear: before.takenYear },
    after: { caption: updated?.caption ?? null, takenYear: updated?.takenYear ?? null },
  });
  return c.json({ id, caption: updated?.caption ?? null, takenYear: updated?.takenYear ?? null });
});

doc({
  method: 'delete',
  path: '/api/v1/persons/:id/photos/:photoId',
  summary: 'その人の写真一覧から外す（写真そのものは消さない）',
  tags: ['photos'],
  params: z.object({ id: uuidSchema, photoId: uuidSchema }),
});
photoRoutes.delete('/persons/:id/photos/:photoId', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const { id, photoId } = parseParams(c, z.object({ id: uuidSchema, photoId: uuidSchema }));
  if (user.role === 'viewer' && user.personId !== id) throw forbidden();
  const db = getDb();
  const removed = await db
    .delete(schema.personPhotos)
    .where(and(eq(schema.personPhotos.personId, id), eq(schema.personPhotos.photoId, photoId)))
    .returning();
  if (removed.length === 0) throw notFound(errorText.photoNotLinked);
  // 代表写真だったなら外す。外さないと、一覧にない写真がアイコンに残る。
  await db
    .update(schema.persons)
    .set({ avatarPhotoId: null })
    .where(and(eq(schema.persons.id, id), eq(schema.persons.avatarPhotoId, photoId)));
  await recordAudit(db, user, {
    action: 'delete',
    entityType: 'person_photo',
    entityId: `${id}:${photoId}`,
    before: removed[0],
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});

const avatarSchema = z.object({
  photoId: uuidSchema,
  /** 顔の位置（0〜1の相対座標）。丸いアイコンの切り出しに使う。 */
  face: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      size: z.number().min(0.05).max(1),
    })
    .nullish(),
});

doc({
  method: 'put',
  path: '/api/v1/persons/:id/avatar',
  summary: '代表写真と、その中の顔の位置を決める',
  tags: ['photos'],
  params: z.object({ id: uuidSchema }),
  body: avatarSchema,
});
photoRoutes.put('/persons/:id/avatar', requireRole('viewer'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  // 閲覧者は自分の写真だけ差し替えられる（要件 5章）。
  if (user.role === 'viewer' && user.personId !== id) throw notFound();
  const input = await parseBody(c, avatarSchema);
  const db = getDb();

  const [photo] = await db
    .select()
    .from(schema.photos)
    .where(and(eq(schema.photos.id, input.photoId), isNull(schema.photos.deletedAt)))
    .limit(1);
  if (!photo) throw notFound(errorText.photoNotFound);

  // 画面では正方形で選んでもらうが、保存は「幅に対する割合」と
  // 「高さに対する割合」に分かれる。写真の縦横比で高さ側を換算しないと、
  // 切り出しが縦につぶれてしまう。
  const aspect = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  const face = input.face
    ? {
        faceX: clamp01(input.face.x),
        faceY: clamp01(input.face.y),
        faceW: clamp01(input.face.size),
        faceH: clamp01(input.face.size * aspect),
      }
    : { faceX: null, faceY: null, faceW: null, faceH: null };

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.personPhotos)
      .values({ id: uuidv7(), personId: id, photoId: input.photoId })
      .onConflictDoNothing();
    await tx
      .insert(schema.photoPeople)
      .values({ id: uuidv7(), personId: id, photoId: input.photoId, ...face })
      .onConflictDoUpdate({
        target: [schema.photoPeople.photoId, schema.photoPeople.personId],
        set: face,
      });
    await tx
      .update(schema.persons)
      .set({ avatarPhotoId: input.photoId })
      .where(eq(schema.persons.id, id));
  });

  await recordAudit(db, user, {
    action: 'update',
    entityType: 'person_avatar',
    entityId: id,
    after: { photoId: input.photoId, face: input.face ?? null },
  });
  publishChange({ type: 'tree', entityId: id, actorUserId: user.id });
  return c.json({ ok: true });
});

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
