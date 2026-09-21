import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { env } from '../env.js';

/**
 * S3を用意しない手元用の置き場所。
 * 本番では使われない（`useLocalMedia()` を参照）。imgproxyの代わりに
 * sharp でその場で切り出し・縮小する。
 */

function root(): string {
  return resolve(env().LOCAL_MEDIA_DIR);
}

/** `..` でディレクトリの外に出られないようにする。 */
function safePath(key: string): string {
  const target = resolve(join(root(), normalize(key)));
  if (target !== root() && !target.startsWith(root() + sep)) {
    throw new Error('置き場所の外は指定できません');
  }
  return target;
}

export async function putLocalObject(key: string, body: Buffer): Promise<void> {
  const target = safePath(key);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, body);
}

export async function getLocalObject(key: string): Promise<Buffer | null> {
  try {
    return await readFile(safePath(key));
  } catch {
    return null;
  }
}

export interface RenderOptions {
  width: number;
  height: number;
  fill: boolean;
  desaturate: boolean;
  /** 顔の位置（0〜1の相対座標）。指定があればそこを切り出す。 */
  crop?: { x: number; y: number; w: number; h: number };
}

/** 保存してある画像から、求められた大きさの1枚を作る。 */
export async function renderLocalImage(
  key: string,
  options: RenderOptions,
): Promise<Buffer | null> {
  const source = await getLocalObject(key);
  if (!source) return null;

  let pipeline = sharp(source).rotate();
  if (options.crop) {
    const meta = await sharp(source).rotate().metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width > 0 && height > 0) {
      const left = Math.max(0, Math.min(width - 1, Math.round(options.crop.x * width)));
      const top = Math.max(0, Math.min(height - 1, Math.round(options.crop.y * height)));
      pipeline = pipeline.extract({
        left,
        top,
        width: Math.max(1, Math.min(width - left, Math.round(options.crop.w * width))),
        height: Math.max(1, Math.min(height - top, Math.round(options.crop.h * height))),
      });
    }
  }
  pipeline = pipeline.resize(options.width, options.height, {
    fit: options.fill ? 'cover' : 'inside',
    withoutEnlargement: !options.fill,
  });
  // 故人は彩度を少し落とす（要件 9章）。
  if (options.desaturate) pipeline = pipeline.modulate({ saturation: 0.65 });
  return pipeline.webp({ quality: 82 }).toBuffer();
}

/**
 * 画像URLの署名。ログインしていても、他人に渡ったURLが
 * いつまでも開けることのないよう期限を持たせる（要件 5章）。
 */
export function signMediaParams(params: URLSearchParams, expires: number): string {
  const canonical = [...params.entries()]
    .filter(([name]) => name !== 'sig')
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
  return createHmac('sha256', env().AUTH_SECRET)
    .update(`${canonical}|${expires}`)
    .digest('base64url');
}

export function verifyMediaSignature(params: URLSearchParams): boolean {
  const expires = Number(params.get('exp'));
  const signature = params.get('sig');
  if (!signature || !Number.isFinite(expires)) return false;
  if (expires * 1000 < Date.now()) return false;
  const expected = signMediaParams(params, expires);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
