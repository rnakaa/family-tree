import { randomUUID } from 'node:crypto';
import {
  catalogItem,
  DAILY_GAME_CAP,
  DUEL_ACCEPT_BONUS,
  petItems,
  WALLET_MAX,
  wearItem,
  wearItems,
} from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import { CoinError, grantCoins, spendCoins, walletSummary } from '../src/services/coins.js';
import {
  consumeItem,
  grantItem,
  ItemError,
  inventory,
  ownedItems,
} from '../src/services/inventory.js';
import { type MatchResult, recordMatch, versusRecord } from '../src/services/matches.js';
import { claimReward, openChest } from '../src/services/rewards.js';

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

/**
 * 実績（#29）の報酬をのぞいた残高。お店やスタンプは実績も動かすので、
 * 買い物やスタンプの計算だけを確かめるときに使う。
 */
async function balanceWithoutAchievements(userId: string): Promise<number> {
  const { balance } = await walletSummary(getDb(), userId);
  const rows = await ledger(userId);
  return (
    balance -
    rows.filter((row) => row.reason === 'achievement').reduce((sum, row) => sum + row.delta, 0)
  );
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

describe('毎日のスタンプカード（#23）', () => {
  interface Daily {
    day: string;
    claimed: boolean;
    stamps: number;
    cards: number;
    streak: number;
    reward: number;
    season: string;
    delta?: number;
    duplicate?: boolean;
  }
  const status = async (who: Account, date: string): Promise<Daily> =>
    (await (await api(`/plaza/daily?date=${date}`, who)).json()) as Daily;
  const claim = async (who: Account, date: string): Promise<Daily> =>
    (await (await api(`/plaza/daily/claim?date=${date}`, who, { method: 'POST' })).json()) as Daily;

  it('1日1回だけ押せて、同じ日の2回目は何もしない', async () => {
    const who = await account('viewer');
    expect(await status(who, '2031-04-01')).toMatchObject({
      claimed: false,
      stamps: 0,
      cards: 0,
      reward: 20,
      season: 'spring',
    });
    expect(await claim(who, '2031-04-01')).toMatchObject({
      claimed: true,
      stamps: 1,
      delta: 20,
      duplicate: false,
      streak: 1,
    });
    expect(await claim(who, '2031-04-01')).toMatchObject({ duplicate: true, delta: 0, stamps: 1 });
    expect(await balanceWithoutAchievements(who.id)).toBe(20);
    // 日付が変わると、また押せる。
    expect(await status(who, '2031-04-02')).toMatchObject({ claimed: false, stamps: 1 });
  });

  it('2つのタブで同時に開いても、もらえるのは1回分だけ', async () => {
    const who = await account('viewer');
    const results = await Promise.all([claim(who, '2031-05-01'), claim(who, '2031-05-01')]);
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
    expect(await balanceWithoutAchievements(who.id)).toBe(20);
  });

  it('7つ目はおまけ付きで、そろったカードはスタンプ帳に入る。休んでもやり直しにならない', async () => {
    const who = await account('viewer');
    // 1日おきに来ても、カードは進む（れんぞくの日数だけが1に戻る）。
    const days = [
      '2031-06-01',
      '2031-06-03',
      '2031-06-05',
      '2031-06-06',
      '2031-06-07',
      '2031-06-09',
    ];
    for (const day of days) await claim(who, day);
    expect(await status(who, '2031-06-10')).toMatchObject({ stamps: 6, cards: 0, reward: 70 });
    const seventh = await claim(who, '2031-06-10');
    expect(seventh).toMatchObject({ stamps: 7, cards: 1, delta: 70, streak: 2 });
    // 次の日は、新しいカードの1つ目。
    expect(await status(who, '2031-06-11')).toMatchObject({
      claimed: false,
      stamps: 0,
      cards: 1,
      reward: 20,
      streak: 2,
    });
    expect(await balanceWithoutAchievements(who.id)).toBe(6 * 20 + 70);
  });

  it('形のおかしい日付は断る', async () => {
    const who = await account('viewer');
    expect((await api('/plaza/daily?date=2031-02-30', who)).status).toBe(400);
  });
});

describe('持ち物（#24）', () => {
  const quantityOf = async (userId: string, itemId: string) =>
    (await inventory(getDb(), userId)).find((item) => item.itemId === itemId)?.quantity ?? 0;

  it('数を持てる品は、増やしたり減らしたりでき、足りなければ使えない', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantItem(db, who.id, 'bait-worm', 'purchase', { quantity: 10 });
    await grantItem(db, who.id, 'bait-worm', 'gift', { quantity: 5 });
    expect(await quantityOf(who.id, 'bait-worm')).toBe(15);
    expect(await consumeItem(db, who.id, 'bait-worm', 3)).toBe(12);
    await expect(consumeItem(db, who.id, 'bait-worm', 20)).rejects.toBeInstanceOf(ItemError);
    await expect(consumeItem(db, who.id, 'bait-shrimp')).rejects.toMatchObject({
      status: 409,
      code: 'items_short',
    });
    expect(await quantityOf(who.id, 'bait-worm')).toBe(12);

    // 同時に使っても、数はマイナスにならない。
    const results = await Promise.allSettled([
      consumeItem(db, who.id, 'bait-worm', 7),
      consumeItem(db, who.id, 'bait-worm', 7),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await quantityOf(who.id, 'bait-worm')).toBe(5);
    // 使い切ると、持ち物からは消える。
    await consumeItem(db, who.id, 'bait-worm', 5);
    expect(await ownedItems(db, who.id)).not.toContain('bait-worm');
  });

  it('服は1着だけ持つ。表にない品は増えない', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantItem(db, who.id, 'straw-hat', 'gift');
    await grantItem(db, who.id, 'straw-hat', 'reward');
    expect(await quantityOf(who.id, 'straw-hat')).toBe(1);
    expect(await grantItem(db, who.id, 'no-such-item', 'gift')).toBe(false);
    const wardrobe = (await (await api('/plaza/wardrobe', who)).json()) as { owned: string[] };
    expect(wardrobe.owned).toContain('straw-hat');
  });

  it('期限の切れた品は持っていないことになり、もう一度もらうと持ち直す', async () => {
    const who = await account('viewer');
    const db = getDb();
    await grantItem(db, who.id, 'beret-wine', 'reward', {
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(await ownedItems(db, who.id)).not.toContain('beret-wine');
    await grantItem(db, who.id, 'beret-wine', 'gift');
    expect(await ownedItems(db, who.id)).toContain('beret-wine');
  });

  it('持っている品を、場所に合わせて身につけられる（API）', async () => {
    const who = await account('viewer');
    await grantItem(getDb(), who.id, 'bait-worm', 'purchase', { quantity: 10 });
    const put = (slot: string, itemId: string | null) =>
      api(`/plaza/loadout/${slot}`, who, { method: 'PUT', body: JSON.stringify({ itemId }) });

    const set = await put('bait', 'bait-worm');
    expect(set.status).toBe(200);
    expect(await set.json()).toEqual({ loadout: { bait: 'bait-worm' } });
    // 持っていない品・場所に合わない品・知らない場所は断る。
    expect((await put('bait', 'bait-squid')).status).toBe(409);
    expect((await put('bait', 'straw-hat')).status).toBe(422);
    expect((await put('hat', 'bait-worm')).status).toBe(422);

    const listed = (await (await api('/plaza/inventory', who)).json()) as {
      items: { itemId: string; quantity: number }[];
      loadout: Record<string, string>;
    };
    expect(listed.items).toContainEqual(
      expect.objectContaining({ itemId: 'bait-worm', quantity: 10 }),
    );
    expect(listed.loadout).toEqual({ bait: 'bait-worm' });

    expect(await (await put('bait', null)).json()).toEqual({ loadout: {} });
  });
});

describe('お店（#25）', () => {
  interface Entry {
    itemId: string;
    price: number;
    pack: number;
    owned: number;
    limited: { endsAt: string; remaining: number | null } | null;
  }
  const buy = (who: Account, body: Record<string, unknown>, date?: string) =>
    api(`/plaza/store/purchase${date ? `?date=${date}` : ''}`, who, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: randomUUID(), ...body }),
    });
  const errorCode = async (response: Response) =>
    ((await response.json()) as { error: { code: string } }).error.code;
  const listing = async (who: Account, date: string) =>
    (await (await api(`/plaza/store?date=${date}`, who)).json()) as {
      items: Entry[];
      picks: string[];
    };

  it('並ぶ品と値段がわかり、コインで買える。数を持てる品は袋の数だけ入る', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 1000, 'admin');
    const store = await listing(who, '2031-10-10');
    expect(store.items.find((entry) => entry.itemId === 'bait-worm')).toMatchObject({
      price: 20,
      pack: 10,
      owned: 0,
      limited: null,
    });
    // 秋の期間限定は、終わる時刻（最後の日の次の日の0時、日本時間）つきで並ぶ。冬の品は並ばない。
    expect(store.items.find((entry) => entry.itemId === 'beanie-maple')?.limited?.endsAt).toBe(
      '2031-11-30T15:00:00.000Z',
    );
    expect(store.items.some((entry) => entry.itemId === 'beanie-santa')).toBe(false);
    // 最初から持っている服と、景品だけの品は並ばない。
    expect(store.items.some((entry) => entry.itemId === 'crown-gold')).toBe(false);
    expect(store.picks.length).toBeGreaterThan(0);

    const bought = await buy(who, { itemId: 'bait-worm', quantity: 2 }, '2031-10-10');
    expect(bought.status).toBe(200);
    expect(await bought.json()).toMatchObject({
      quantity: 20,
      spent: 40,
      balance: 960,
      duplicate: false,
    });
    const bag = await inventory(getDb(), who.id);
    expect(bag.find((row) => row.itemId === 'bait-worm')?.quantity).toBe(20);
  });

  it('コインが足りないと買えず、コインも品物も変わらない', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 10, 'admin');
    const response = await buy(who, { itemId: 'bait-worm' });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('coins_short');
    expect(await balanceWithoutAchievements(who.id)).toBe(10);
    expect(await inventory(getDb(), who.id)).toEqual([]);
  });

  it('期間の外では買えない（サーバーで確かめる）。服はもう持っていたら買えない', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 5000, 'admin');
    const outside = await buy(who, { itemId: 'beanie-santa' }, '2031-10-10');
    expect(outside.status).toBe(409);
    expect(await errorCode(outside)).toBe('not_on_sale');
    expect((await buy(who, { itemId: 'beanie-santa' }, '2031-12-10')).status).toBe(200);
    const again = await buy(who, { itemId: 'beanie-santa' }, '2031-12-11');
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('already_owned');
    // 断ったときは、コインも使っていない。
    expect(await balanceWithoutAchievements(who.id)).toBe(5000 - 1500);
    // 景品だけの品（レア）は売らない。
    expect(await errorCode(await buy(who, { itemId: 'crown-gold' }))).toBe('not_on_sale');
  });

  it('期間限定の上限に届いたら、それ以上は買えない', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 1000, 'admin');
    for (let round = 0; round < 3; round++) {
      expect((await buy(who, { itemId: 'bait-sakura-shrimp' }, '2031-04-01')).status).toBe(200);
    }
    const fourth = await buy(who, { itemId: 'bait-sakura-shrimp' }, '2031-04-01');
    expect(fourth.status).toBe(409);
    expect(await errorCode(fourth)).toBe('purchase_limit');
    expect(await balanceWithoutAchievements(who.id)).toBe(1000 - 3 * 80);
    const store = await listing(who, '2031-04-01');
    expect(
      store.items.find((entry) => entry.itemId === 'bait-sakura-shrimp')?.limited?.remaining,
    ).toBe(0);
    // 上限のある品は、1回に1袋ずつ。
    expect(
      (await buy(who, { itemId: 'bait-sakura-shrimp', quantity: 2 }, '2031-04-02')).status,
    ).toBe(422);
  });

  it('ボタンを二度押しても（同じ鍵）、1回分しか買えない', async () => {
    const who = await account('viewer');
    await grantCoins(getDb(), who.id, 500, 'admin');
    const idempotencyKey = randomUUID();
    const responses = await Promise.all([
      buy(who, { itemId: 'bait-shrimp', idempotencyKey }),
      buy(who, { itemId: 'bait-shrimp', idempotencyKey }),
    ]);
    const results = (await Promise.all(responses.map((response) => response.json()))) as {
      duplicate: boolean;
    }[];
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
    expect(await balanceWithoutAchievements(who.id)).toBe(440);
    const bag = await inventory(getDb(), who.id);
    expect(bag.find((row) => row.itemId === 'bait-shrimp')?.quantity).toBe(10);
  });
});

describe('お店で買って贈る（#26）', () => {
  const buyGift = (who: Account, body: Record<string, unknown>) =>
    api('/plaza/gifts/buy', who, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: randomUUID(), ...body }),
    });
  const errorCode = async (response: Response) =>
    ((await response.json()) as { error: { code: string } }).error.code;

  it('亡くなった方につながったアカウントには、無料でも買っても贈れない', async () => {
    const sender = await account('viewer');
    const passed = await account('viewer');
    const created = await api('/persons', owner, {
      method: 'POST',
      body: JSON.stringify({
        given: '故人',
        family: '贈り物',
        isLiving: false,
        deathDate: { year: 2001, calendar: 'gregorian', qualifier: 'exact' },
      }),
    });
    const person = (await created.json()) as { id: string };
    await getDb()
      .update(schema.user)
      .set({ personId: person.id })
      .where(eq(schema.user.id, passed.id));

    const people = (await (await api('/plaza/gift-recipients', sender)).json()) as {
      people: { id: string }[];
    };
    expect(people.people.some((entry) => entry.id === passed.id)).toBe(false);
    const free = await api('/plaza/gifts', sender, {
      method: 'POST',
      body: JSON.stringify({ to: passed.id, item: 'straw-hat' }),
    });
    expect(free.status).toBe(404);
    await grantCoins(getDb(), sender.id, 500, 'admin');
    expect((await buyGift(sender, { to: passed.id, itemId: 'bait-worm' })).status).toBe(404);
    expect(await balanceWithoutAchievements(sender.id)).toBe(500);
  });

  it('買った品は、相手がいなくても届き、開けると数ごと入る。コインは贈る人から出る', async () => {
    const sender = await account('viewer');
    const receiver = await account('viewer');
    await grantCoins(getDb(), sender.id, 500, 'admin');
    const sent = await buyGift(sender, {
      to: receiver.id,
      itemId: 'bait-shrimp',
      message: 'つりに行こう',
      wrap: 'blue',
    });
    expect(sent.status).toBe(201);
    const { gift, spent } = (await sent.json()) as { gift: { id: string }; spent: number };
    expect(spent).toBe(60);
    expect(await balanceWithoutAchievements(sender.id)).toBe(440);
    // 買って贈っても、1日1回のプレゼントは、まだ贈れる。
    const today = (await (await api('/plaza/wardrobe', sender)).json()) as {
      today: { sent: unknown };
    };
    expect(today.today.sent).toBeNull();

    const wardrobe = (await (await api('/plaza/wardrobe', receiver)).json()) as {
      inbox: { id: string; wrap: string | null; message: string }[];
    };
    expect(wardrobe.inbox).toContainEqual(
      expect.objectContaining({ id: gift.id, wrap: 'blue', message: 'つりに行こう' }),
    );
    const opened = await api(`/plaza/gifts/${gift.id}/open`, receiver, { method: 'POST' });
    expect(await opened.json()).toEqual({ item: 'bait-shrimp' });
    const bag = await inventory(getDb(), receiver.id);
    expect(bag.find((row) => row.itemId === 'bait-shrimp')?.quantity).toBe(10);
    // 2回開けても、二重には入らない。
    await api(`/plaza/gifts/${gift.id}/open`, receiver, { method: 'POST' });
    expect(
      (await inventory(getDb(), receiver.id)).find((row) => row.itemId === 'bait-shrimp')?.quantity,
    ).toBe(10);
  });

  it('相手がもう持っている服・まだ開けていない贈り物にある服は、贈らない', async () => {
    const sender = await account('viewer');
    const receiver = await account('viewer');
    await grantCoins(getDb(), sender.id, 2000, 'admin');
    await grantItem(getDb(), receiver.id, 'beret-wine', 'gift');
    const owned = await buyGift(sender, { to: receiver.id, itemId: 'beret-wine' });
    expect(owned.status).toBe(409);
    expect(await errorCode(owned)).toBe('recipient_has');
    expect((await buyGift(sender, { to: receiver.id, itemId: 'ribbon-pink' })).status).toBe(201);
    const waiting = await buyGift(sender, { to: receiver.id, itemId: 'ribbon-pink' });
    expect(await errorCode(waiting)).toBe('recipient_has');
  });

  it('買って贈れるのは1日10回まで。止めた人あての、開けていない贈り物はコインを返す', async () => {
    const sender = await account('viewer');
    const receiver = await account('viewer');
    await grantCoins(getDb(), sender.id, 1000, 'admin');
    for (let round = 0; round < 10; round++) {
      expect((await buyGift(sender, { to: receiver.id, itemId: 'bait-worm' })).status).toBe(201);
    }
    const eleventh = await buyGift(sender, { to: receiver.id, itemId: 'bait-worm' });
    expect(eleventh.status).toBe(409);
    expect(await errorCode(eleventh)).toBe('gift_bought_limit');
    expect(await balanceWithoutAchievements(sender.id)).toBe(1000 - 10 * 20);

    // オーナーが相手のアカウントを止めると、10個ぶんのコインが贈った人に戻る。
    const stopped = await api(`/admin/users/${receiver.id}`, owner, {
      method: 'PATCH',
      body: JSON.stringify({ disabled: true }),
    });
    expect(stopped.status).toBe(200);
    expect(await balanceWithoutAchievements(sender.id)).toBe(1000);
    const rows = await getDb()
      .select()
      .from(schema.plazaGifts)
      .where(eq(schema.plazaGifts.toUserId, receiver.id));
    expect(rows.every((row) => row.refundedAt !== null)).toBe(true);
  });
});

describe('ゲームの報酬（#27）', () => {
  const board = (userId: string, opponentId: string, extra: Record<string, unknown> = {}) =>
    ({
      kind: 'board',
      game: 'checkers',
      userId,
      opponentId,
      result: 'win',
      moves: 30,
      flawless: false,
      promoted: false,
      key: `test:${randomUUID()}`,
      ...extra,
    }) as const;
  /** 決めた順に数を返す（宝箱のくじを思いどおりに引く）。 */
  const script = (...values: number[]) => {
    let index = 0;
    return () => values[Math.min(index++, values.length - 1)]!;
  };

  it('対局は勝ち負けでコイン。すぐ終わった対局は0。報酬は1日5局、同じ相手とは2局まで', async () => {
    const who = await account('viewer');
    const db = getDb();
    expect(await claimReward(db, board(who.id, 'x', { moves: 3 }))).toEqual({
      coins: 0,
      capped: false,
      chest: null,
    });
    const rival = randomUUID();
    expect((await claimReward(db, board(who.id, rival))).coins).toBe(30);
    expect((await claimReward(db, board(who.id, rival, { result: 'draw' }))).coins).toBe(15);
    // 同じ相手とは2局まで。
    expect(await claimReward(db, board(who.id, rival))).toMatchObject({ coins: 0, capped: true });
    // ほかの相手となら、合わせて5局まで。
    for (let round = 0; round < 3; round++) {
      expect((await claimReward(db, board(who.id, randomUUID()))).coins).toBe(30);
    }
    expect(await claimReward(db, board(who.id, randomUUID()))).toMatchObject({
      coins: 0,
      capped: true,
    });
  });

  it('トロッコは正解の数でコイン、ゴールなら宝箱。報酬は1日5回まで', async () => {
    const who = await account('viewer');
    const db = getDb();
    const trolleyClaim = (correct: number, goal: boolean) =>
      ({
        kind: 'trolley',
        userId: who.id,
        correct,
        rounds: 5,
        goal,
        riders: [who.id],
        key: `test:${randomUUID()}`,
      }) as const;
    expect(await claimReward(db, trolleyClaim(3, false))).toEqual({
      coins: 9,
      capped: false,
      chest: null,
    });
    // くじが 0.5 ならコイン（20〜50）。
    const goal = await claimReward(db, trolleyClaim(5, true), script(0.5, 0));
    expect(goal.coins).toBe(25);
    expect(goal.chest).toEqual({ item: null, coins: 20, duplicate: false });
    for (let run = 0; run < 3; run++) await claimReward(db, trolleyClaim(1, false));
    // 6回目は、コインも宝箱も出ない。
    expect(await claimReward(db, trolleyClaim(5, true))).toEqual({
      coins: 0,
      capped: true,
      chest: null,
    });
  });

  it('宝箱の服は、まだ持っていないものから出る。全部持っていればコインに替える', async () => {
    const who = await account('viewer');
    const db = getDb();
    // 0.8 は「めずらしい」。持っていない、めずらしい服が1着入る。
    const uncommon = await openChest(db, who.id, `test:${randomUUID()}`, script(0.8, 0));
    expect(uncommon.duplicate).toBe(false);
    expect(wearItem(uncommon.item!)?.rarity).toBe('uncommon');
    expect(await ownedItems(db, who.id)).toContain(uncommon.item);
    // 0.99 は「エピック」。エピックの服と、景品だけのペット（小さなドラゴン、#44）を全部持っていたら、
    // コインに替える（1日の上限で削られる）。
    const epics = [
      ...wearItems.filter((item) => item.rarity === 'epic' && !item.limited),
      ...petItems.filter((item) => item.rarity === 'epic' && item.prizeOnly),
    ];
    expect(epics.map((item) => item.id)).toContain('pet-dragon');
    for (const item of epics) await grantItem(db, who.id, item.id, 'reward');
    const duplicate = await openChest(db, who.id, `test:${randomUUID()}`, script(0.99, 0));
    expect(duplicate.duplicate).toBe(true);
    expect(epics.map((item) => item.id)).toContain(duplicate.item);
    expect(duplicate.coins).toBeGreaterThan(0);
  });
});

describe('ひろば全体の効き目（#28）', () => {
  interface Decor {
    season: string;
    evening: boolean;
    effect: {
      id: string;
      kind: string;
      variant: string;
      by: { name: string } | null;
      endsAt: string;
    } | null;
  }
  const decorAt = async (who: Account, date: string) =>
    ((await (await api(`/plaza/decor?date=${date}`, who)).json()) as { decor: Decor }).decor;
  const use = (who: Account, body: Record<string, unknown>, date: string) =>
    api(`/plaza/effects?date=${date}`, who, { method: 'POST', body: JSON.stringify(body) });

  beforeEach(async () => {
    // 効き目は、ひろば全体で1本の順番待ち。前のテストの効き目が残っていると順番がずれる（テスト用のDBだけ）。
    await getDb().delete(schema.plazaWorldEffects);
  });

  it('景色チケットを使うと景色が変わり、7日たつと戻る', async () => {
    const who = await account('viewer');
    await grantItem(getDb(), who.id, 'scenery-ticket', 'purchase');
    expect((await decorAt(who, '2140-10-10')).season).toBe('autumn');
    const used = await use(who, { itemId: 'scenery-ticket', variant: 'yozakura' }, '2140-10-10');
    expect(used.status).toBe(201);
    expect(await used.json()).toMatchObject({ kind: 'effect', queued: false });

    const during = await decorAt(who, '2140-10-16');
    expect(during).toMatchObject({ season: 'spring', evening: true });
    expect(during.effect).toMatchObject({
      kind: 'scenery',
      variant: 'yozakura',
      by: { name: 'コイン' },
    });
    // 7日たつと、いつもの季節に戻る。
    const after = await decorAt(who, '2140-10-18');
    expect(after.season).toBe('autumn');
    expect(after.effect).toBeNull();
    // チケットは使うとなくなる。
    expect(
      (await use(who, { itemId: 'scenery-ticket', variant: 'island' }, '2140-10-18')).status,
    ).toBe(409);
  });

  it('2人が続けて使うと、順番に効く。オーナーが取り消すと、次が繰り上がる', async () => {
    const first = await account('viewer');
    const second = await account('viewer');
    for (const who of [first, second])
      await grantItem(getDb(), who.id, 'scenery-ticket', 'purchase');
    await use(first, { itemId: 'scenery-ticket', variant: 'snow-country' }, '2141-03-01');
    const queued = await use(second, { itemId: 'scenery-ticket', variant: 'island' }, '2141-03-01');
    expect(await queued.json()).toMatchObject({ kind: 'effect', queued: true });

    const listed = (await (await api('/plaza/effects?date=2141-03-02', second)).json()) as {
      active: { variant: string } | null;
      queue: { variant: string; startsAt: string }[];
    };
    expect(listed.active?.variant).toBe('snow-country');
    expect(listed.queue.map((effect) => effect.variant)).toEqual(['island']);
    expect((await decorAt(second, '2141-03-05')).season).toBe('winter');
    // 1つ目が終わったら、2つ目が始まる。
    expect((await decorAt(second, '2141-03-09')).effect?.variant).toBe('island');

    // オーナーが1つ目を取り消すと、2つ目がそのときから始まる。
    const active = (await decorAt(owner, '2141-03-02')).effect!;
    const cancel = await api(`/plaza/effects/${active.id}?date=2141-03-02`, owner, {
      method: 'DELETE',
    });
    expect(cancel.status).toBe(200);
    expect((await decorAt(owner, '2141-03-02')).effect?.variant).toBe('island');
    // 取り消された品は、使った人の持ち物に戻る。
    expect(
      (await inventory(getDb(), first.id)).find((row) => row.itemId === 'scenery-ticket')?.quantity,
    ).toBe(1);
    // オーナーでなければ取り消せない。
    const island = (await decorAt(owner, '2141-03-02')).effect!;
    expect(
      (await api(`/plaza/effects/${island.id}?date=2141-03-02`, first, { method: 'DELETE' }))
        .status,
    ).toBe(403);
  });

  it('お天気玉は1時間。花火はその場で、順番には入らない。選べない景色や、持っていない品は断る', async () => {
    const who = await account('viewer');
    await grantItem(getDb(), who.id, 'weather-orb', 'purchase', { quantity: 2 });
    await grantItem(getDb(), who.id, 'fireworks-set', 'purchase');
    expect(
      (await use(who, { itemId: 'weather-orb', variant: 'sunny' }, '2142-06-01T10')).status,
    ).toBe(422);
    expect(
      (await use(who, { itemId: 'weather-orb', variant: 'rainbow' }, '2142-06-01T10')).status,
    ).toBe(201);
    expect((await decorAt(who, '2142-06-01T10')).effect).toMatchObject({
      kind: 'weather',
      variant: 'rainbow',
    });
    expect((await decorAt(who, '2142-06-01T11')).effect).toBeNull();
    const fireworks = await use(who, { itemId: 'fireworks-set' }, '2142-06-01T10');
    expect(await fireworks.json()).toEqual({ kind: 'fireworks' });
    expect((await use(who, { itemId: 'fireworks-set' }, '2142-06-01T10')).status).toBe(409);
    expect((await use(who, { itemId: 'straw-hat' }, '2142-06-01T10')).status).toBe(422);
  });

  it('宝箱からは、特別な品も出る', async () => {
    const who = await account('viewer');
    const script = (...values: number[]) => {
      let index = 0;
      return () => values[Math.min(index++, values.length - 1)]!;
    };
    // 0.87 は「特別な品」。
    const prize = await openChest(getDb(), who.id, `test:${randomUUID()}`, script(0.87, 0));
    expect(prize.item && catalogItem(prize.item)?.kind).toBe('special');
    expect(await ownedItems(getDb(), who.id)).toContain(prize.item);
  });
});

describe('勝負の記録と対決（#41）', () => {
  it('2人のあいだの成績を、自分から見て数える', async () => {
    const [a, b, c] = [await account('viewer'), await account('viewer'), await account('viewer')];
    const at = new Date('2142-07-01T03:00:00Z');
    const base = {
      game: 'chess',
      kind: 'casual',
      startedAt: at,
      endedAt: at,
      counted: true,
    } as const;
    await recordMatch(getDb(), { ...base, playerIds: [a.id, b.id], winnerId: a.id });
    await recordMatch(getDb(), { ...base, playerIds: [b.id, a.id], winnerId: a.id });
    await recordMatch(getDb(), { ...base, playerIds: [a.id, b.id], winnerId: b.id });
    await recordMatch(getDb(), { ...base, playerIds: [a.id, b.id], winnerId: null });
    await recordMatch(getDb(), { ...base, playerIds: [a.id, c.id], winnerId: c.id });
    const response = await api(`/plaza/matches/versus/${b.id}`, a);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ wins: 2, losses: 1, draws: 1 });
    expect(await versusRecord(getDb(), b.id, a.id)).toEqual({ wins: 1, losses: 2, draws: 1 });
    expect(await versusRecord(getDb(), b.id, c.id)).toEqual({ wins: 0, losses: 0, draws: 0 });
  });

  it('対決なら、勝った人の実績を数え、受けた人におまけ（同じ相手からは1日2回まで）', async () => {
    const [a, b] = [await account('viewer'), await account('viewer')];
    const at = new Date('2142-07-02T03:00:00Z');
    const duel: Omit<MatchResult, 'winnerId'> = {
      game: 'checkers',
      kind: 'duel',
      playerIds: [a.id, b.id],
      startedAt: at,
      endedAt: at,
      counted: true,
      duel: { challenger: a.id, accepter: b.id },
    };
    const stat = async (userId: string) => {
      const [row] = await getDb()
        .select({ value: schema.plazaStats.value })
        .from(schema.plazaStats)
        .where(and(eq(schema.plazaStats.userId, userId), eq(schema.plazaStats.key, 'duel_wins')));
      return row?.value ?? 0;
    };
    expect((await recordMatch(getDb(), { ...duel, winnerId: a.id })).bonus).toBe(DUEL_ACCEPT_BONUS);
    expect((await recordMatch(getDb(), { ...duel, winnerId: b.id })).bonus).toBe(DUEL_ACCEPT_BONUS);
    expect((await recordMatch(getDb(), { ...duel, winnerId: a.id })).bonus).toBe(0);
    // すぐ終わった対決は、記録には残すが、実績とおまけには数えない。
    const quick = await recordMatch(getDb(), { ...duel, winnerId: b.id, counted: false });
    expect(quick.bonus).toBe(0);
    expect(await stat(a.id)).toBe(2);
    expect(await stat(b.id)).toBe(1);
    expect(await versusRecord(getDb(), a.id, b.id)).toEqual({ wins: 2, losses: 2, draws: 0 });
    // 次の日には、またおまけが出る。
    const next = new Date('2142-07-03T03:00:00Z');
    const again = await recordMatch(getDb(), {
      ...duel,
      startedAt: next,
      endedAt: next,
      winnerId: null,
    });
    expect(again.bonus).toBe(DUEL_ACCEPT_BONUS);
  });
});
