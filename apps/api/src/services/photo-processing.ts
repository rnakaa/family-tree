import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { encode as encodeBlurhash } from 'blurhash';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { getDb, schema } from '../db/index.js';
import { env } from '../env.js';
import { logger } from '../logger.js';
import { cleanPhoto } from './clean-photo.js';
import { fetchAsJpeg, s3 } from './storage.js';

/**
 * アップロードされた写真から位置情報（EXIF）を消し、寸法と blurhash を記録する
 * （要件 5章・10章）。サムネイルの生成は imgproxy が都度おこなう。
 */
export async function processPhoto(photoId: string): Promise<void> {
  const db = getDb();
  const [photo] = await db
    .select()
    .from(schema.photos)
    .where(eq(schema.photos.id, photoId))
    .limit(1);
  if (!photo) return;

  const object = await s3().send(
    new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: photo.storageKey }),
  );
  if (!object.Body) return;
  const original = Buffer.from(await object.Body.transformToByteArray());

  // 回転情報だけ反映し、他のメタデータ（GPSを含む）は落とす。
  // iPhone の HEIC は、ここで JPEG に変えて置きかえる（位置情報の入った元の写真を残さない）。
  const heic = photo.contentType === 'image/heic';
  const cleaned = await cleanPhoto(heic ? await fetchAsJpeg(photo.storageKey) : original);
  const contentType = heic ? 'image/jpeg' : photo.contentType;
  const { width, height } = cleaned.info;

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

  await s3().send(
    new PutObjectCommand({
      Bucket: env().S3_BUCKET,
      Key: photo.storageKey,
      Body: cleaned.data,
      ContentType: contentType,
    }),
  );

  await db
    .update(schema.photos)
    .set({
      width,
      height,
      contentType,
      byteSize: cleaned.data.byteLength,
      blurhash,
      processed: true,
    })
    .where(eq(schema.photos.id, photoId));
  logger.info({ photoId, width, height }, '写真を処理しました（EXIF除去・blurhash生成）');
}
