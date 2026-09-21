import { createHmac } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env.js';

let client: S3Client | null = null;

function s3(): S3Client {
  if (client) return client;
  const config = env();
  client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    },
  });
  return client;
}

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/heic': 'heic',
};

export function storageKeyFor(photoId: string, contentType: string): string {
  const ext = extensions[contentType] ?? 'bin';
  return `photos/${photoId.slice(0, 2)}/${photoId}.${ext}`;
}

/**
 * ブラウザから直接S3へ上げるための署名付きURL。
 * サーバーのディスクに画像を置かないので、APIを何台に増やしても動く（要件 3章）。
 */
export async function createUploadUrl(
  storageKey: string,
  contentType: string,
  contentLength: number,
  ttlSeconds = 600,
): Promise<{ url: string; headers: Record<string, string>; expiresAt: Date }> {
  const command = new PutObjectCommand({
    Bucket: env().S3_BUCKET,
    Key: storageKey,
    ContentType: contentType,
    ContentLength: contentLength,
  });
  let url = await getSignedUrl(s3(), command, { expiresIn: ttlSeconds });
  const publicEndpoint = env().S3_PUBLIC_ENDPOINT;
  if (publicEndpoint) url = url.replace(env().S3_ENDPOINT, publicEndpoint.replace(/\/$/, ''));
  return {
    url,
    headers: { 'Content-Type': contentType },
    expiresAt: new Date(Date.now() + ttlSeconds * 1000),
  };
}

export interface MediaOptions {
  width?: number;
  height?: number;
  /** 丸型アイコン用の正方形切り抜き。 */
  fill?: boolean;
  /** 故人は彩度を落として表示する（要件 9章）。 */
  desaturate?: boolean;
  ttlSeconds?: number;
}

/**
 * imgproxy の署名付きURL。`exp` を付けて数時間で失効させる（要件 5章）。
 * ログインしていない人にURLが渡っても、期限切れで開けない。
 */
export function mediaUrl(storageKey: string, options: MediaOptions = {}): string {
  const config = env();
  const width = options.width ?? 256;
  const height = options.height ?? width;
  const ttl = options.ttlSeconds ?? config.MEDIA_URL_TTL;
  const expires = Math.floor(Date.now() / 1000) + ttl;
  const source = Buffer.from(`s3://${config.S3_BUCKET}/${storageKey}`).toString('base64url');

  const parts = [
    `exp:${expires}`,
    `rs:${options.fill ? 'fill' : 'fit'}:${width}:${height}:0`,
    'g:sm',
  ];
  if (options.desaturate) parts.push('sa:0.65');
  parts.push('f:avif');
  const path = `/${parts.join('/')}/${source}`;

  if (!config.IMGPROXY_KEY || !config.IMGPROXY_SALT)
    return `${config.IMGPROXY_URL}/insecure${path}`;
  const hmac = createHmac('sha256', Buffer.from(config.IMGPROXY_KEY, 'hex'));
  hmac.update(Buffer.from(config.IMGPROXY_SALT, 'hex'));
  hmac.update(path);
  const signature = hmac.digest('base64url');
  return `${config.IMGPROXY_URL}/${signature}${path}`;
}
