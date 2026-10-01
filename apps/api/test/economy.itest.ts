import { randomUUID } from 'node:crypto';
import { defaultEconomyConfig, type EconomyConfig } from '@family-tree/plaza';
import { and, desc, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import { grantCoins, spendCoins, walletSummary } from '../src/services/coins.js';
import { claimDaily } from '../src/services/daily.js';
import { forgetEconomyConfig } from '../src/services/economy-config.js';
import { economyReport } from '../src/services/economy-report.js';
import { inventory } from '../src/services/inventory.js';
import { claimReward } from '../src/services/rewards.js';

/**
 * オーナー向けの、ひろばの経済の画面（rnakaa/family-tree#30）を、本物の PostgreSQL で確かめる。
 */
const app = createApp();
const origin = new URL(env().APP_URL).origin;

interface Account {
  id: string;
  cookie: string;
}

async function account(role: 'owner' | 'admin' | 'viewer'): Promise<Account> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `economy-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'familytree-economy';
  await auth.api.signUpEmail({ body: { email, password, name: '経済', locale: 'ja' } });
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

/** 既定の値から、一部だけ変えた設定。 */
function configWith(change: (config: EconomyConfig) => void): EconomyConfig {
  const config = structuredClone(defaultEconomyConfig);
  change(config);
  return config;
}

let owner: Account;
let admin: Account;
let viewer: Account;

beforeAll(async () => {
  owner = await account('owner');
  admin = await account('admin');
  viewer = await account('viewer');
});

afterEach(async () => {
  // 経済の設定は、ひろば全体で1つ。ほかのテストに残さない。
  await getDb().delete(schema.plazaConfig);
  forgetEconomyConfig();
});

afterAll(async () => {
  await closeDb();
});

describe('ひろばの経済の画面（#30）', () => {
  it('見られるのはオーナーと管理者だけ。設定を変えられるのはオーナーだけ（APIでも断る）', async () => {
    expect((await api('/admin/plaza/economy', viewer)).status).toBe(403);
    expect((await api('/admin/plaza/economy', admin)).status).toBe(200);
    expect((await api('/admin/plaza/economy', owner)).status).toBe(200);
    const body = JSON.stringify(defaultEconomyConfig);
    expect((await api('/admin/plaza/config', admin, { method: 'PUT', body })).status).toBe(403);
    expect((await api('/admin/plaza/config', viewer, { method: 'PUT', body })).status).toBe(403);
    const target = await account('viewer');
    const adjust = JSON.stringify({ itemId: 'seed-tulip', delta: 5, note: 'テスト' });
    expect(
      (await api(`/admin/users/${target.id}/items`, admin, { method: 'POST', body: adjust }))
        .status,
    ).toBe(403);
  });

  it('値段の倍率を変えると、お店の値段と払うコインが変わる。変えたことは監査ログに残る', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 500, 'admin');
    const doubled = configWith((config) => {
      config.priceScale.seed = 200;
    });
    const saved = await api('/admin/plaza/config', owner, {
      method: 'PUT',
      body: JSON.stringify(doubled),
    });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { config: EconomyConfig }).config.priceScale.seed).toBe(200);

    const listing = (await (await api('/plaza/store', who)).json()) as {
      items: { itemId: string; price: number }[];
    };
    expect(listing.items.find((entry) => entry.itemId === 'seed-tulip')?.price).toBe(120);
    const bought = await api('/plaza/store/purchase', who, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'seed-tulip', quantity: 1, idempotencyKey: randomUUID() }),
    });
    expect(((await bought.json()) as { spent: number }).spent).toBe(120);
    // 画面の値段の表示にも使う。
    const pub = (await (await api('/plaza/economy', who)).json()) as { config: EconomyConfig };
    expect(pub.config.priceScale.seed).toBe(200);

    const [log] = await getDb()
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityType, 'plaza_config'))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(1);
    expect(log?.userId).toBe(owner.id);
    expect((log!.before as EconomyConfig).priceScale.seed).toBe(100);
    expect((log!.after as EconomyConfig).priceScale.seed).toBe(200);
  });

  it('報酬と1日の上限を変えると、スタンプ・対局の報酬と上限が変わる', async () => {
    const who = await account('viewer');
    const db = getDb();
    await api('/admin/plaza/config', owner, {
      method: 'PUT',
      body: JSON.stringify(
        configWith((config) => {
          config.dailyStamp.coins = 5;
          config.board.checkers.win = 60;
          config.caps.dailyGame = 100;
          config.caps.boardGamesPerDay = 1;
        }),
      ),
    });
    expect((await claimDaily(db, who.id, new Date('2150-01-10T03:00:00Z'))).delta).toBe(5);
    const claim = {
      kind: 'board' as const,
      game: 'checkers' as const,
      userId: who.id,
      opponentId: randomUUID(),
      result: 'win' as const,
      moves: 30,
      flawless: false,
      promoted: false,
    };
    expect((await claimReward(db, { ...claim, key: `test:${randomUUID()}` })).coins).toBe(60);
    // 1日1局までにしたので、2局目は出ない。
    expect(
      await claimReward(db, { ...claim, opponentId: randomUUID(), key: `test:${randomUUID()}` }),
    ).toMatchObject({ coins: 0, capped: true });
    expect((await walletSummary(db, who.id)).today.cap).toBe(100);
  });

  it('範囲の外の値は断る（壊れた経済にしない）', async () => {
    const broken = configWith((config) => {
      config.priceScale.wear = 5;
    });
    const response = await api('/admin/plaza/config', owner, {
      method: 'PUT',
      body: JSON.stringify(broken),
    });
    expect(response.status).toBe(422);
  });

  it('出回っているコイン・30日の出入り・レア度ごとの品・大きな出入りがわかる', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantCoins(db, who.id, 1200, 'admin', { ref: 'テスト' });
    await spendCoins(db, who.id, 400, 'purchase', { ref: 'beret-wine' });
    await api(`/admin/users/${who.id}/items`, owner, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'beret-wine', delta: 1, note: 'テスト' }),
    });
    const report = await economyReport(db);
    expect(report.circulation.total).toBeGreaterThanOrEqual(800);
    expect(report.circulation.wallets).toBeGreaterThan(0);
    expect(report.days).toHaveLength(30);
    const today = report.days.at(-1)!;
    expect(today.in.admin).toBeGreaterThanOrEqual(1200);
    expect(today.out.purchase).toBeGreaterThanOrEqual(400);
    const uncommon = report.rarity.find((entry) => entry.rarity === 'uncommon')!;
    expect(uncommon.owners).toBeGreaterThanOrEqual(1);
    expect(report.accounts).toBeGreaterThanOrEqual(report.circulation.wallets > 0 ? 1 : 0);
    expect(report.recent).toContainEqual(
      expect.objectContaining({
        delta: 1200,
        reason: 'admin',
        user: expect.objectContaining({ id: who.id }),
      }),
    );
  });

  it('オーナーは1人の品物を足したり引いたりでき、理由と前後の数が監査ログに残る', async () => {
    const who = await account('viewer');
    const adjust = (itemId: string, delta: number) =>
      api(`/admin/users/${who.id}/items`, owner, {
        method: 'POST',
        body: JSON.stringify({ itemId, delta, note: '手で直す' }),
      });
    expect(await (await adjust('seed-tulip', 12)).json()).toEqual({ quantity: 12 });
    expect(await (await adjust('seed-tulip', -5)).json()).toEqual({ quantity: 7 });
    // 持っているより多くは引けない（0になる）。
    expect(await (await adjust('seed-tulip', -50)).json()).toEqual({ quantity: 0 });
    // 服は1着。引くとなくなる。
    expect(await (await adjust('beret-wine', 3)).json()).toEqual({ quantity: 1 });
    expect(await (await adjust('beret-wine', -1)).json()).toEqual({ quantity: 0 });
    expect((await inventory(getDb(), who.id)).map((row) => row.itemId)).not.toContain('beret-wine');
    expect((await adjust('no-such-item', 1)).status).toBe(422);
    const logs = await getDb()
      .select()
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.entityType, 'plaza_inventory'),
          eq(schema.auditLog.entityId, `${who.id}:seed-tulip`),
        ),
      );
    expect(logs).toHaveLength(3);
    expect(logs.map((log) => (log.after as { note: string }).note)).toContain('手で直す');
  });
});
