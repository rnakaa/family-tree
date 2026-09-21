import { createInterface } from 'node:readline/promises';
import { eq } from 'drizzle-orm';
import { auth } from '../auth.js';
import { closeDb, getDb, schema } from '../db/index.js';
import { logger } from '../logger.js';

/**
 * 最初のオーナーを作る（要件 5章 `make init-admin`）。
 * 自由登録は閉じてあるので、ここから始めて招待で家族を増やす。
 */
async function main(): Promise<void> {
  const fromEnv = {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    name: process.env.ADMIN_NAME,
  };
  let { email, password, name } = fromEnv;

  if (!email || !password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    email ??= (await rl.question('メールアドレス: ')).trim();
    name ??= (await rl.question('お名前: ')).trim();
    password ??= (await rl.question('パスワード（8文字以上）: ')).trim();
    rl.close();
  }
  name ??= email.split('@')[0] ?? 'オーナー';

  if (password.length < 8) {
    console.error('パスワードは8文字以上にしてください。');
    process.exit(1);
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);
  if (existing) {
    await db.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, existing.id));
    console.log(`${email} をオーナーにしました。`);
    await closeDb();
    return;
  }

  const created = await auth.api.signUpEmail({
    body: { email, password, name, locale: 'ja' },
  });
  await db.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, created.user.id));
  console.log(`オーナー ${email} を作りました。ログインして家族を招待してください。`);
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, '管理者を作れませんでした');
  process.exit(1);
});
