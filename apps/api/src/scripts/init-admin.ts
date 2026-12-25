import { createInterface } from 'node:readline/promises';
import { defaultLocale, type Locale, locales } from '@family-tree/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { auth } from '../auth.js';
import { closeDb, getDb, schema } from '../db/index.js';
import { logger } from '../logger.js';

/**
 * 最初のオーナーを作る（要件 5章 `make init-admin`）。
 * 自由登録は閉じてあるので、ここから始めて招待で家族を増やす。
 * パスワードは本人がこの画面で打つ。打った文字は画面にも、コマンドの履歴にも、ログにも残らない。
 * （ADMIN_EMAIL などの環境変数は、自動テスト用）
 */

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** 打った文字を画面に出さずに1行読む。 */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  return new Promise((resolve) => {
    let value = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\nやめました。\n');
          process.exit(130);
        }
        if (char === '\u007f' || char === '\b') value = [...value].slice(0, -1).join('');
        else if (char >= ' ') value += char;
      }
    };
    stdin.on('data', onData);
  });
}

async function askPassword(): Promise<string> {
  for (;;) {
    const password = await askHidden('パスワード（8文字以上。画面には出ません）: ');
    if (password.length < 8) {
      console.log('8文字以上にしてください。');
      continue;
    }
    if ((await askHidden('もう一度: ')) === password) return password;
    console.log('2回のパスワードが違います。もう一度お願いします。');
  }
}

async function main(): Promise<void> {
  const interactive = !!process.stdin.isTTY;
  if (!interactive && !(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD)) {
    console.error('ターミナルから `make init-admin` で動かしてください。');
    process.exit(1);
  }

  const typed = process.env.ADMIN_EMAIL ?? (await ask('メールアドレス: '));
  const parsed = z.email().safeParse(typed.trim().toLowerCase());
  if (!parsed.success) {
    console.error('メールアドレスの形になっていません。');
    process.exit(1);
  }
  const email = parsed.data;

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);
  if (existing) {
    await db.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, existing.id));
    console.log(`${email} はもうあるので、オーナーにしました（パスワードは前のままです）。`);
    await closeDb();
    return;
  }

  const name =
    process.env.ADMIN_NAME ??
    ((interactive && (await ask('お名前: '))) || email.split('@')[0] || 'オーナー');
  const language =
    process.env.ADMIN_LOCALE ??
    (interactive ? await ask(`言語（${locales.join(' / ')}、そのまま Enter で ja）: `) : '');
  const locale = (locales as readonly string[]).includes(language)
    ? (language as Locale)
    : defaultLocale;
  const password = process.env.ADMIN_PASSWORD ?? (await askPassword());
  if (password.length < 8) {
    console.error('パスワードは8文字以上にしてください。');
    process.exit(1);
  }

  const created = await auth.api.signUpEmail({ body: { email, password, name, locale } });
  await db.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, created.user.id));
  console.log(`オーナー ${email} を作りました。ログインして家族を招待してください。`);
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, '管理者を作れませんでした');
  process.exit(1);
});
