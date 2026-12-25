import type { Locale } from '@family-tree/shared';
import { eq } from 'drizzle-orm';
import { closeDb, getDb, schema } from './db/index.js';
import { logger } from './logger.js';
import { notifyAnniversaries } from './services/anniversaries.js';
import { runBackup } from './services/backup.js';
import { mailTemplates, sendMail } from './services/mail.js';
import { processPhoto } from './services/photo-processing.js';
import { getBoss, queues, stopQueue } from './services/queue.js';
import { siteFamilyName } from './services/site.js';
import { advanceTournaments } from './services/tournaments.js';

/**
 * メール送信・画像処理・GEDCOM取込・誕生日通知・バックアップを担当する。
 * APIと同じイメージで、起動コマンドだけ変えて動かす（要件 11章）。
 */
async function main(): Promise<void> {
  const boss = await getBoss();

  await boss.work(queues['mail.send'], async ([job]) => {
    if (!job) return;
    await sendMail(job.data as { to: string; subject: string; text: string });
  });

  await boss.work(queues['photo.process'], async ([job]) => {
    if (!job) return;
    const { photoId } = job.data as { photoId: string };
    await processPhoto(photoId).catch((error: unknown) => {
      logger.error({ err: error, photoId }, '写真を処理できませんでした');
      throw error;
    });
  });

  await boss.work(queues['anniversary.notify'], async () => {
    const count = await notifyAnniversaries();
    logger.info({ count }, '記念日のお知らせを送りました');
  });

  await boss.work(queues['backup.run'], async () => {
    try {
      await runBackup();
    } catch (error) {
      logger.error({ err: error }, 'バックアップに失敗しました');
      await notifyOwners(error);
      throw error;
    }
  });

  await boss.work(queues['tournament.tick'], async () => {
    await advanceTournaments(getDb());
  });
  // 毎日深夜3時にバックアップ、朝8時に記念日のお知らせ。トーナメントは1分ごとに進める（#42）。
  await boss.schedule(queues['backup.run'], '0 3 * * *', {}, { tz: 'Asia/Tokyo' });
  await boss.schedule(queues['anniversary.notify'], '0 8 * * *', {}, { tz: 'Asia/Tokyo' });
  await boss.schedule(queues['tournament.tick'], '* * * * *', {}, { tz: 'Asia/Tokyo' });

  logger.info('Workerを起動しました');
}

async function notifyOwners(error: unknown): Promise<void> {
  const owners = await getDb()
    .select({ email: schema.user.email, locale: schema.user.locale })
    .from(schema.user)
    .where(eq(schema.user.role, 'owner'));
  const reason = error instanceof Error ? error.message : String(error);
  for (const owner of owners) {
    const locale = owner.locale as Locale;
    const template = mailTemplates(locale).backupFailed(await siteFamilyName(locale), reason);
    await sendMail({ to: owner.email, ...template }).catch(() => {});
  }
}

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Workerの終了処理を始めます');
  await stopQueue();
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

main().catch((error) => {
  logger.fatal({ err: error }, 'Workerを起動できませんでした');
  process.exit(1);
});
