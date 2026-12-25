import { sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { uuidv7 } from 'uuidv7';
import { getDb } from '../db/index.js';
import { tooManyRequests } from '../errors.js';
import { errorText } from '../i18n/errors.js';

/**
 * 呼び出した人の接続元。本番では Caddy が、Cloudflare の CF-Connecting-IP から決めた1つだけを
 * X-Forwarded-For に入れ直す（infra/tunnel/Caddyfile）。画面が送ってきた値は届かない。
 */
export function clientIp(headers: Headers): string | null {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
}

/**
 * ログイン前に呼べる口（招待の確認・6桁コードなど）の、IPごとの回数制限。
 * Better Auth と同じ rateLimit の表に置くので、API を何台に増やしても効く。
 * 表は Better Auth が5分より古い行を消すので、window は 300 秒までにする。
 */
export async function limitByIp(
  c: Context,
  name: string,
  max: number,
  windowSeconds = 60,
): Promise<void> {
  await limitByKey(`${clientIp(c.req.raw.headers) ?? 'no-ip'}|app:${name}`, max, windowSeconds);
}

/** ログインした人の、くり返しの書き込みの回数制限。1軒の家族は接続元が同じなので、人ごとに数える。 */
export async function limitByUser(
  userId: string,
  name: string,
  max: number,
  windowSeconds = 60,
): Promise<void> {
  await limitByKey(`user:${userId}|app:${name}`, max, windowSeconds);
}

async function limitByKey(key: string, max: number, windowSeconds: number): Promise<void> {
  const now = Date.now();
  const allowed = await getDb().transaction(async (tx) => {
    // key に一意の制約がないので、同じ key の数え上げは順番に行う。
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    const [row] = await tx.execute<{ count: number; lastRequest: string }>(
      sql`select "count", "lastRequest" from "rateLimit" where "key" = ${key} limit 1`,
    );
    if (!row) {
      await tx.execute(
        sql`insert into "rateLimit" ("id", "key", "count", "lastRequest") values (${uuidv7()}, ${key}, 1, ${now})`,
      );
      return true;
    }
    const fresh = now - Number(row.lastRequest) < windowSeconds * 1000;
    if (fresh && row.count >= max) return false;
    await tx.execute(
      sql`update "rateLimit" set "count" = ${fresh ? row.count + 1 : 1}, "lastRequest" = ${now} where "key" = ${key}`,
    );
    return true;
  });
  if (!allowed) throw tooManyRequests(errorText.tooManyTries);
}
