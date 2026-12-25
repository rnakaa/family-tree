import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { eq, lt } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { env } from '../env.js';
import { logger } from '../logger.js';
import { s3 } from './storage.js';

const BACKUP_DIR = process.env.BACKUP_DIR ?? '/backups';

export interface BackupResult {
  file: string;
  bytes: number;
  photos: number;
}

/**
 * DBのダンプと写真をまとめて保存する（要件 11章）。
 * `make backup` と worker の毎日のジョブが同じ処理を呼ぶ。
 */
export async function runBackup(): Promise<BackupResult> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const file = join(BACKUP_DIR, 'db', `family-tree-${stamp}.sql.gz`);
  await mkdir(dirname(file), { recursive: true });

  await dumpDatabase(file);
  const { size } = await stat(file);
  const photos = await backupPhotos(join(BACKUP_DIR, 'photos'));
  await writeFile(
    join(BACKUP_DIR, 'latest.json'),
    JSON.stringify({ file, bytes: size, photos, at: new Date().toISOString() }, null, 2),
  );

  await getDb()
    .insert(schema.appSettings)
    .values({ id: 'singleton', lastBackupAt: new Date(), lastBackupBytes: size })
    .onConflictDoUpdate({
      target: schema.appSettings.id,
      set: { lastBackupAt: new Date(), lastBackupBytes: size },
    });

  await applyRetention(join(BACKUP_DIR, 'db'));
  await pruneAttempts();
  logger.info({ file, bytes: size, photos }, 'バックアップを取りました');
  return { file, bytes: size, photos };
}

function dumpDatabase(target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'pg_dump',
      ['--no-owner', '--no-privileges', '--format=plain', env().DATABASE_URL],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    // 終わりの知らせは、流し終わるより先に来ることもあるので、先に待ち始める。
    const exited = new Promise<number | null>((done, fail) => {
      child.on('error', fail);
      child.on('close', done);
    });
    // 途中で止まったものを、できあがったバックアップと間違えないよう、最後に名前を付ける。
    const partial = `${target}.partial`;
    Promise.all([
      exited,
      pipeline(child.stdout, createGzip({ level: 6 }), createWriteStream(partial, { mode: 0o600 })),
    ])
      .then(async ([code]) => {
        if (code !== 0) throw new Error(`pg_dump failed: ${stderr}`);
        await rename(partial, target);
        resolve();
      })
      .catch(async (error) => {
        await unlink(partial).catch(() => {});
        reject(error);
      });
  });
}

/** 写真は差分だけ取る。すでに同じサイズで保存済みのものは飛ばす。 */
async function backupPhotos(target: string): Promise<number> {
  const config = env();
  if (!config.S3_ACCESS_KEY_ID) return 0;
  const client = s3();
  let token: string | undefined;
  let copied = 0;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: config.S3_BUCKET, ContinuationToken: token }),
    );
    for (const object of page.Contents ?? []) {
      if (!object.Key) continue;
      const destination = join(target, object.Key);
      const existing = await stat(destination).catch(() => null);
      if (existing && existing.size === object.Size) continue;
      await mkdir(dirname(destination), { recursive: true });
      const body = await client.send(
        new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: object.Key }),
      );
      if (!body.Body) continue;
      await pipeline(
        body.Body as NodeJS.ReadableStream,
        createWriteStream(`${destination}.partial`, { mode: 0o600 }),
      );
      await rename(`${destination}.partial`, destination);
      copied++;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return copied;
}

/** ログインの試行と使い終わったコードは、30日で消す（メールアドレスと接続元を、ため込まない）。 */
async function pruneAttempts(): Promise<void> {
  const before = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  await getDb().delete(schema.loginAttempt).where(lt(schema.loginAttempt.createdAt, before));
  await getDb().delete(schema.resetCodes).where(lt(schema.resetCodes.createdAt, before));
}

/** 直近7日・毎週4週・毎月12か月を残す（要件 11章）。 */
export async function applyRetention(directory: string, now = new Date()): Promise<string[]> {
  const files = (await readdir(directory).catch(() => []))
    .filter((name) => name.endsWith('.sql.gz'))
    .sort()
    .reverse();
  const keep = new Set<string>();
  const seenWeeks = new Set<string>();
  const seenMonths = new Set<string>();
  const dayMs = 24 * 60 * 60 * 1000;

  for (const name of files) {
    const date = parseStamp(name);
    if (!date) {
      keep.add(name);
      continue;
    }
    const ageDays = (now.getTime() - date.getTime()) / dayMs;
    if (ageDays <= 7) {
      keep.add(name);
      continue;
    }
    const week = `${date.getUTCFullYear()}-W${Math.floor(date.getTime() / (7 * dayMs))}`;
    const month = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    if (ageDays <= 31 && !seenWeeks.has(week) && seenWeeks.size < 4) {
      seenWeeks.add(week);
      keep.add(name);
      continue;
    }
    if (ageDays <= 366 && !seenMonths.has(month) && seenMonths.size < 12) {
      seenMonths.add(month);
      keep.add(name);
    }
  }

  const removed: string[] = [];
  for (const name of files) {
    if (keep.has(name)) continue;
    await unlink(join(directory, name)).catch(() => {});
    removed.push(name);
  }
  return removed;
}

function parseStamp(name: string): Date | null {
  const match = name.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})/);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)));
}

export async function lastBackup(): Promise<{ at: Date | null; bytes: number | null }> {
  const [row] = await getDb()
    .select({ at: schema.appSettings.lastBackupAt, bytes: schema.appSettings.lastBackupBytes })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.id, 'singleton'))
    .limit(1);
  return { at: row?.at ?? null, bytes: row?.bytes ?? null };
}
