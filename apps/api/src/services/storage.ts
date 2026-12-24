import { createHmac } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env, useLocalMedia } from '../env.js';
import { signMediaParams } from './local-media.js';

let client: S3Client | null = null;

/** S3 の窓口。写真の処理とバックアップも、これを使う。 */
export function s3(): S3Client {
  if (client) return client;
  const config = env();
  client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    // 既定のままだと、署名付きURLに「空の中身」のチェックサムが入り、写真を送れない。
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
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
  photoId?: string,
): Promise<{ url: string; headers: Record<string, string>; expiresAt: Date }> {
  // 手元ではS3が無いので、APIが直接受け取る（本番では通らない）。
  if (useLocalMedia() && photoId) {
    return {
      url: `/api/v1/photos/${photoId}/raw`,
      headers: { 'Content-Type': contentType },
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    };
  }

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
  /** 顔の位置（0〜1の相対座標）。丸いアイコンをここに合わせて切り出す。 */
  crop?: { x: number; y: number; w: number; h: number } | null;
}

/** imgproxy への道に、署名を付ける。 */
function signImgproxyPath(path: string): string {
  const config = env();
  if (!config.IMGPROXY_KEY || !config.IMGPROXY_SALT) return `/insecure${path}`;
  const hmac = createHmac('sha256', Buffer.from(config.IMGPROXY_KEY, 'hex'));
  hmac.update(Buffer.from(config.IMGPROXY_SALT, 'hex'));
  hmac.update(path);
  return `/${hmac.digest('base64url')}${path}`;
}

/**
 * 保管してある写真を、imgproxy で JPEG にして受け取る（サーバーの中だけの通り道）。
 * iPhone の HEIC は sharp では読めないが、imgproxy なら読める。
 */
export async function fetchAsJpeg(storageKey: string): Promise<Buffer> {
  const config = env();
  const source = Buffer.from(`s3://${config.S3_BUCKET}/${storageKey}`).toString('base64url');
  const path = signImgproxyPath(`/q:92/f:jpg/${source}`);
  const response = await fetch(`${config.IMGPROXY_INTERNAL_URL}${path}`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`imgproxy で変換できませんでした（${response.status}）`);
  return Buffer.from(await response.arrayBuffer());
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

  if (useLocalMedia()) {
    const params = new URLSearchParams({
      key: storageKey,
      w: String(width),
      h: String(height),
      exp: String(expires),
    });
    if (options.fill) params.set('fill', '1');
    if (options.desaturate) params.set('sat', '1');
    if (options.crop) {
      params.set(
        'crop',
        [options.crop.x, options.crop.y, options.crop.w, options.crop.h].map(round4).join(','),
      );
    }
    params.set('sig', signMediaParams(params, expires));
    return `/api/v1/media?${params.toString()}`;
  }

  const source = Buffer.from(`s3://${config.S3_BUCKET}/${storageKey}`).toString('base64url');

  const parts = [`exp:${expires}`];
  // 顔の位置が分かっているときは、そこを切り出してから縮める。
  if (options.crop) {
    const { x, y, w, h } = options.crop;
    parts.push(`crop:${round4(w)}:${round4(h)}:nowe:${round4(x)}:${round4(y)}`);
  }
  parts.push(`rs:${options.fill ? 'fill' : 'fit'}:${width}:${height}:0`, 'g:sm');
  if (options.desaturate) parts.push('sa:0.65');
  parts.push('f:avif');
  const path = `/${parts.join('/')}/${source}`;

  return `${config.IMGPROXY_URL}${signImgproxyPath(path)}`;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
