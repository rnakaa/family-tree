import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../env.js';
import { s3 } from '../services/storage.js';

/**
 * バックアップの写真を、保存先（Garage）へ戻す（`make restore` が呼ぶ）。
 * もうあるものは触らないので、何度動かしてもよい。
 */
const types: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
};

async function main(): Promise<void> {
  const root = join(process.env.BACKUP_DIR ?? '/backups', 'photos');
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  let restored = 0;
  let kept = 0;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.endsWith('.partial')) continue;
    const path = join(entry.parentPath, entry.name);
    const target = { Bucket: env().S3_BUCKET, Key: relative(root, path) };
    const exists = await s3()
      .send(new HeadObjectCommand(target))
      .then(() => true)
      .catch((error: { name?: string }) => {
        if (error.name === 'NotFound') return false;
        throw error;
      });
    if (exists) {
      kept++;
      continue;
    }
    const type = types[entry.name.split('.').pop() ?? ''];
    await s3().send(
      new PutObjectCommand({ ...target, Body: await readFile(path), ContentType: type }),
    );
    restored++;
  }
  console.log(`写真を ${restored} 枚戻しました（もうあったもの ${kept} 枚）。`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
