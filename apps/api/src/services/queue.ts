import PgBoss from 'pg-boss';
import { env } from '../env.js';
import { logger } from '../logger.js';

/**
 * 時間のかかる処理はWorkerに回す（要件 3章）。
 * キューはPostgreSQLだけで動く pg-boss。台数を増やす段階でValkeyへ移せるよう、
 * 呼び出し側はこのモジュールしか触らない。
 */
export const queues = {
  'mail.send': 'mail.send',
  'photo.process': 'photo.process',
  'gedcom.import': 'gedcom.import',
  'anniversary.notify': 'anniversary.notify',
  'backup.run': 'backup.run',
  'tournament.tick': 'tournament.tick',
} as const;

export type QueueName = keyof typeof queues;

export interface QueuePayloads {
  'mail.send': { to: string; subject: string; text: string; html?: string };
  'photo.process': { photoId: string };
  'gedcom.import': { uploadId: string; userId: string };
  'anniversary.notify': Record<string, never>;
  'backup.run': Record<string, never>;
  /** トーナメントを時間で進める（#42）。 */
  'tournament.tick': Record<string, never>;
}

let boss: PgBoss | null = null;
let starting: Promise<PgBoss> | null = null;

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  if (!starting) {
    starting = (async () => {
      const instance = new PgBoss({ connectionString: env().DATABASE_URL, schema: 'pgboss' });
      instance.on('error', (error) =>
        logger.error({ err: error }, 'ジョブキューでエラーが起きました'),
      );
      await instance.start();
      for (const name of Object.values(queues)) await instance.createQueue(name);
      boss = instance;
      return instance;
    })();
  }
  return starting;
}

export async function enqueue<T extends QueueName>(
  name: T,
  payload: QueuePayloads[T],
  options: { startAfter?: Date; singletonKey?: string } = {},
): Promise<void> {
  try {
    const instance = await getBoss();
    await instance.send(queues[name], payload as object, {
      startAfter: options.startAfter,
      singletonKey: options.singletonKey,
      retryLimit: 5,
      retryBackoff: true,
      expireInMinutes: 30,
    });
  } catch (error) {
    // ジョブを積めなくても本流の操作は止めない。
    logger.error({ err: error, queue: name }, 'ジョブを積めませんでした');
  }
}

export async function stopQueue(): Promise<void> {
  if (boss) {
    await boss.stop({ graceful: true });
    boss = null;
    starting = null;
  }
}
