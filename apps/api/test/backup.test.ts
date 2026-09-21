import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyRetention } from '../src/services/backup.js';

async function makeBackups(names: string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ft-backup-'));
  for (const name of names) await writeFile(join(dir, name), 'x');
  return dir;
}

function stampName(date: Date): string {
  return `family-tree-${date.toISOString().replace(/[:.]/g, '-').slice(0, 16)}.sql.gz`;
}

describe('バックアップの世代管理', () => {
  it('直近7日分はすべて残す', async () => {
    const now = new Date('2026-09-21T03:00:00Z');
    const names = Array.from({ length: 7 }, (_, i) =>
      stampName(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)),
    );
    const dir = await makeBackups(names);
    const removed = await applyRetention(dir, now);
    expect(removed).toEqual([]);
    expect((await readdir(dir)).length).toBe(7);
  });

  it('古いものは週次・月次だけ残して消す', async () => {
    const now = new Date('2026-09-21T03:00:00Z');
    const names = Array.from({ length: 200 }, (_, i) =>
      stampName(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)),
    );
    const dir = await makeBackups(names);
    await applyRetention(dir, now);
    const left = await readdir(dir);
    // 直近7日 + 週次4本 + 月次12本まで。
    expect(left.length).toBeLessThanOrEqual(7 + 4 + 12);
    expect(left.length).toBeGreaterThan(7);
  });

  it('日付が読めないファイルは消さない', async () => {
    const dir = await makeBackups(['manual-before-upgrade.sql.gz']);
    expect(await applyRetention(dir, new Date())).toEqual([]);
  });
});
