import { eq, sql } from 'drizzle-orm';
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

  // 初期の質問リストを入れる。管理者が足した質問や、書き換えた文言は触らない。
  const existing = await db
    .select({ id: schema.questions.id, text: schema.questions.text })
    .from(schema.questions);
  const byJapanese = new Map(existing.map((row) => [row.text.ja ?? '', row]));

  const missing = seedQuestions
    .map((question, index) => ({ question, index }))
    .filter(({ question }) => !byJapanese.has(question.ja));
  if (missing.length > 0) {
    await db.insert(schema.questions).values(
      missing.map(({ question, index }) => ({
        id: uuidv7(),
        category: question.category,
        text: { ja: question.ja, en: question.en, ru: question.ru },
        answerType: question.answerType ?? 'short',
        target: question.target ?? 'self',
        minAge: question.minAge ?? null,
        position: index,
      })),
    );
  }

  // 言語を増やしたときは、すでに入っている質問にも訳を足す。
  // 既にある訳は上書きしないので、手で直した文言は残る。
  let translated = 0;
  for (const question of seedQuestions) {
    const row = byJapanese.get(question.ja);
    if (!row) continue;
    const merged = { ja: question.ja, en: question.en, ru: question.ru, ...row.text };
    if (JSON.stringify(merged) === JSON.stringify(row.text)) continue;
    await db.update(schema.questions).set({ text: merged }).where(eq(schema.questions.id, row.id));
    translated++;
  }

  logger.info(
    { questionsAdded: missing.length, questionsTranslated: translated },
    'マイグレーションが完了しました',
  );
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, 'マイグレーションに失敗しました');
  process.exit(1);
});
