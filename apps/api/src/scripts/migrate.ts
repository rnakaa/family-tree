import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { uuidv7 } from 'uuidv7';
import { seedQuestions } from '../data/questions.js';
import { closeDb, getDb, schema } from '../db/index.js';
import { logger } from '../logger.js';

/**
 * 起動時に1回だけ流すマイグレーション（要件 3章・11章）。
 * 専用のコンテナで実行し、APIやWorkerは触らない。
 */
async function main(): Promise<void> {
  const db = getDb();
  // あいまい検索（pg_trgm）はインデックスより先に用意する。
  await db.execute(sql`create extension if not exists pg_trgm`);
  await migrate(db, { migrationsFolder: new URL('../../drizzle', import.meta.url).pathname });

  await db.insert(schema.appSettings).values({ id: 'singleton' }).onConflictDoNothing();

  // 初期の質問リストを入れる。すでにある質問は上書きしない。
  const existing = await db.select({ text: schema.questions.text }).from(schema.questions);
  const known = new Set(existing.map((row) => row.text.ja ?? ''));
  const missing = seedQuestions
    .map((question, index) => ({ question, index }))
    .filter(({ question }) => !known.has(question.ja));
  if (missing.length > 0) {
    await db.insert(schema.questions).values(
      missing.map(({ question, index }) => ({
        id: uuidv7(),
        category: question.category,
        text: { ja: question.ja, en: question.en },
        answerType: question.answerType ?? 'short',
        target: question.target ?? 'self',
        minAge: question.minAge ?? null,
        position: index,
      })),
    );
  }

  logger.info({ questionsAdded: missing.length }, 'マイグレーションが完了しました');
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, 'マイグレーションに失敗しました');
  process.exit(1);
});
