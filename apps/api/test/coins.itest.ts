import { randomUUID } from 'node:crypto';
import { DAILY_GAME_CAP, WALLET_MAX } from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import { CoinError, grantCoins, spendCoins, walletSummary } from '../src/services/coins.js';

/**
 * コインの財布と台帳（rnakaa/family-tree#22）を、本物の PostgreSQL で確かめる。
 */
const app = createApp();
const origin = new URL(env().APP_URL).origin;

interface Account {
  id: string;
  cookie: string;
}

async function account(role: 'owner' | 'viewer'): Promise<Account> {
  // 何人もログインするので、IP単位の連打よけ（rateLimit）に引っかからないよう数え直す。
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `coins-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'familytree-coins';
  await auth.api.signUpEmail({ body: { email, password, name: 'コイン', locale: 'ja' } });
  const [created] = await getDb()
    .update(schema.user)
    .set({ role })
    .where(eq(schema.user.email, email))
    .returning({ id: schema.user.id });
  const response = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  return { id: created!.id, cookie };
}

async function api(path: string, who: Account, init: RequestInit = {}): Promise<Response> {
  return await app.request(`http://localhost/api/v1${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', origin, cookie: who.cookie },
  });
}

async function ledger(userId: string) {
  return getDb()
    .select()
    .from(schema.plazaCoinLedger)
    .where(eq(schema.plazaCoinLedger.userId, userId));
}

let owner: Account;

beforeAll(async () => {
  owner = await account('owner');
});

afterAll(async () => {
  await closeDb();
});

describe('コインの財布と台帳（#22）', () => {
  it('入れて使うと、残高と台帳がそろう', async () => {
    const who = await account('viewer');
    const db = getDb();
    expect((await walletSummary(db, who.id)).balance).toBe(0);
    await grantCoins(db, who.id, 120, 'daily');
    const spent = await spendCoins(db, who.id, 45, 'purchase', { ref: 'straw-hat' });
    expect(spent).toEqual({ delta: -45, balance: 75, duplicate: false });
    const rows = await ledger(who.id);
    expect(rows.map((row) => row.delta).sort((a, b) => a - b)).toEqual([-45, 120]);
    expect(rows.reduce((sum, row) => sum + row.delta, 0)).toBe(75);
    await expect(spendCoins(db, who.id, 76, 'purchase')).rejects.toMatchObject({
      status: 409,
      code: 'coins_short',
    });
  });

  it('同時に2回使おうとしても、残高はマイナスにならない', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantCoins(db, who.id, 100, 'admin');
    const results = await Promise.allSettled([
      spendCoins(db, who.id, 80, 'purchase'),
      spendCoins(db, who.id, 80, 'purchase'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(CoinError);
    expect((await walletSummary(db, who.id)).balance).toBe(20);
    expect((await ledger(who.id)).filter((row) => row.delta < 0)).toHaveLength(1);
  });

  it('同じ鍵の報酬は、同時に届いても一度しか払わない', async () => {
    const who = await account('viewer');
    const db = getDb();
    const key = `test:${randomUUID()}`;
    const results = await Promise.all([
      grantCoins(db, who.id, 40, 'game', { key, capGroup: 'game' }),
      grantCoins(db, who.id, 40, 'game', { key, capGroup: 'game' }),
    ]);
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
    expect((await walletSummary(db, who.id)).balance).toBe(40);
    // 使うときも同じ（二重に引かない）。
    const spendKey = `test:${randomUUID()}`;
    await spendCoins(db, who.id, 10, 'purchase', { key: spendKey });
    const again = await spendCoins(db, who.id, 10, 'purchase', { key: spendKey });
    expect(again.duplicate).toBe(true);
    expect((await walletSummary(db, who.id)).balance).toBe(30);
  });

  it('ゲームでもらえるのは1日200まで。スタンプなど、ほかの入る道は上限に数えない', async () => {
    const who = await account('viewer');
    const db = getDb();
    expect((await grantCoins(db, who.id, 150, 'game', { capGroup: 'game' })).delta).toBe(150);
    expect((await grantCoins(db, who.id, 100, 'game', { capGroup: 'game' })).delta).toBe(
      DAILY_GAME_CAP - 150,
    );
    const capped = await grantCoins(db, who.id, 10, 'game', { capGroup: 'game' });
    expect(capped.delta).toBe(0);
    // 削られて0でも、台帳には残る（「今日の上限」と出すため）。
    expect((await ledger(who.id)).some((row) => row.delta === 0)).toBe(true);
    expect((await grantCoins(db, who.id, 20, 'daily')).delta).toBe(20);
    const summary = await walletSummary(db, who.id);
    expect(summary.balance).toBe(DAILY_GAME_CAP + 20);
    expect(summary.today).toEqual({ earned: DAILY_GAME_CAP, cap: DAILY_GAME_CAP });
  });

  it('財布は99,999まで。あふれるぶんは入らない', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantCoins(db, who.id, WALLET_MAX - 10, 'admin');
    expect((await grantCoins(db, who.id, 50, 'daily')).delta).toBe(10);
    expect((await walletSummary(db, who.id)).balance).toBe(WALLET_MAX);
  });

  it('APIで、残高・今日の量・記録（新しい順・続きから）を読める', async () => {
    const who = await account('viewer');
    const db = getDb();
    for (const amount of [10, 20, 30]) await grantCoins(db, who.id, amount, 'daily');
    const wallet = (await (await api('/plaza/wallet', who)).json()) as {
      balance: number;
      today: { earned: number; cap: number };
      resetAt: string;
    };
    expect(wallet.balance).toBe(60);
    expect(wallet.today.cap).toBe(DAILY_GAME_CAP);
    expect(new Date(wallet.resetAt).getTime()).toBeGreaterThan(Date.now());

    const first = (await (await api('/plaza/wallet/history?limit=2', who)).json()) as {
      entries: { delta: number }[];
      next: string | null;
    };
    expect(first.entries.map((entry) => entry.delta)).toEqual([30, 20]);
    expect(first.next).toBeTruthy();
    const second = (await (
      await api(`/plaza/wallet/history?limit=2&cursor=${first.next}`, who)
    ).json()) as {
      entries: { delta: number }[];
      next: string | null;
    };
    expect(second.entries.map((entry) => entry.delta)).toEqual([10]);
    expect(second.next).toBeNull();
    // 人の記録は読めない（自分のぶんだけ）。
    const mine = (await (await api('/plaza/wallet', owner)).json()) as { balance: number };
    expect(mine.balance).not.toBe(60);
  });

  it('オーナーは手でコインを足し引きでき、台帳と監査ログに残る。ほかの人はできない', async () => {
    const who = await account('viewer');
    const added = await api(`/admin/users/${who.id}/coins`, owner, {
      method: 'POST',
      body: JSON.stringify({ delta: 300, note: 'お祝い' }),
    });
    expect(added.status).toBe(200);
    expect(await added.json()).toEqual({ balance: 300, delta: 300 });
    const taken = await api(`/admin/users/${who.id}/coins`, owner, {
      method: 'POST',
      body: JSON.stringify({ delta: -100, note: 'まちがい' }),
    });
    expect(await taken.json()).toEqual({ balance: 200, delta: -100 });
    // 持っているより多くは引けない。
    const tooMuch = await api(`/admin/users/${who.id}/coins`, owner, {
      method: 'POST',
      body: JSON.stringify({ delta: -500 }),
    });
    expect(tooMuch.status).toBe(409);

    const rows = await ledger(who.id);
    expect(rows.every((row) => row.reason === 'admin' && row.counterparty === owner.id)).toBe(true);
    const audit = await getDb()
      .select()
      .from(schema.auditLog)
      .where(
        and(eq(schema.auditLog.entityType, 'plaza_wallet'), eq(schema.auditLog.entityId, who.id)),
      );
    expect(audit).toHaveLength(2);

    expect(
      (
        await api(`/admin/users/${who.id}/coins`, who, {
          method: 'POST',
          body: JSON.stringify({ delta: 1000 }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(`/admin/users/${who.id}/coins`, owner, {
          method: 'POST',
          body: JSON.stringify({ delta: 0 }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/admin/users/nobody-here/coins', owner, {
          method: 'POST',
          body: JSON.stringify({ delta: 5 }),
        })
      ).status,
    ).toBe(404);
  });
});
