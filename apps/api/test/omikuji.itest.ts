import { randomUUID } from 'node:crypto';
import { fortuneLuck, prices } from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { CoinError, grantCoins, walletSummary } from '../src/services/coins.js';
import { loadTackle } from '../src/services/fishing.js';
import { throwCoin, todaysFortune } from '../src/services/omikuji.js';

/** 噴水のおみくじ（rnakaa/family-tree#43）を、本物の PostgreSQL で確かめる。 */

afterAll(async () => {
  await closeDb();
});

async function person(coins: number): Promise<string> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `omikuji-${randomUUID().slice(0, 8)}@example.com`;
  await auth.api.signUpEmail({
    body: { email, password: 'familytree-omikuji', name: 'おみくじ', locale: 'ja' },
  });
  const [row] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));
  if (coins > 0) await grantCoins(getDb(), row!.id, coins, 'admin', { key: `seed:${email}` });
  return row!.id;
}

async function stat(userId: string, key: string): Promise<number> {
  const [row] = await getDb()
    .select({ value: schema.plazaStats.value })
    .from(schema.plazaStats)
    .where(and(eq(schema.plazaStats.userId, userId), eq(schema.plazaStats.key, key)));
  return row?.value ?? 0;
}

describe('噴水のおみくじ（#43）', () => {
  it('コインが減って、おみくじが出る。同じ日に何度引いても、1回目の結果は変わらない', async () => {
    const userId = await person(100);
    const now = new Date('2142-08-01T03:00:00Z');
    const first = await throwCoin(getDb(), userId, { now, random: () => 0.99 });
    expect(first.repeat).toBe(false);
    expect(first.price).toBe(prices.omikuji);
    expect(first.balance).toBe(100 - prices.omikuji);
    // 2回目は、乱数が違っても同じ結果。コインは出ていく。
    const second = await throwCoin(getDb(), userId, { now, random: () => 0 });
    expect(second.repeat).toBe(true);
    expect(second.fortune).toEqual(first.fortune);
    expect(second.balance).toBe(100 - prices.omikuji * 2);
    expect(await todaysFortune(getDb(), userId, now)).toEqual(first.fortune);
    expect((await walletSummary(getDb(), userId)).balance).toBe(100 - prices.omikuji * 2);
    // 次の日は、また引ける。
    const tomorrow = new Date('2142-08-02T03:00:00Z');
    const next = await throwCoin(getDb(), userId, { now: tomorrow, random: () => 0 });
    expect(next.repeat).toBe(false);
    expect(next.fortune.day).toBe('2142-08-02');
    expect(await stat(userId, 'fountain_coins')).toBe(3);
  });

  it('コインが足りなければ投げられず、おみくじも決まらない', async () => {
    const userId = await person(5);
    const now = new Date('2142-08-03T03:00:00Z');
    await expect(throwCoin(getDb(), userId, { now })).rejects.toThrow(CoinError);
    expect(await todaysFortune(getDb(), userId, now)).toBeNull();
    expect((await walletSummary(getDb(), userId)).balance).toBe(5);
  });

  it('大吉が続いた回数を数え、その日の釣りに小さなおまけがつく', async () => {
    const userId = await person(200);
    // 乱数0なら大吉（いちばん前）。3日続けて大吉、4日目は凶（いちばん後ろ）。
    for (const day of ['04', '05', '06']) {
      const now = new Date(`2142-08-${day}T03:00:00Z`);
      const wish = await throwCoin(getDb(), userId, { now, random: () => 0 });
      expect(wish.fortune.fortune).toBe('daikichi');
    }
    expect(await stat(userId, 'daikichi_streak')).toBe(3);
    const bad = new Date('2142-08-07T03:00:00Z');
    expect(
      (await throwCoin(getDb(), userId, { now: bad, random: () => 0.999 })).fortune.fortune,
    ).toBe('kyo');
    expect(await stat(userId, 'daikichi_streak')).toBe(3);
    const lucky = await loadTackle(getDb(), userId, new Date('2142-08-06T05:00:00Z'));
    expect(lucky.tackle.luck).toBe(fortuneLuck.daikichi);
    const unlucky = await loadTackle(getDb(), userId, bad);
    expect(unlucky.tackle.luck).toBe(0);
  });
});
