import { randomUUID } from 'node:crypto';
import { achievementById, WALLET_MAX } from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import type { RewardClaim } from '../src/realtime/games.js';
import {
  evaluate,
  presenceUpdates,
  recordGame,
  recordGift,
  recordStats,
  StatBuffer,
  type StatUpdate,
  saveProfile,
  syncCollection,
} from '../src/services/achievements.js';
import { aquarium, displayFish, myTank } from '../src/services/aquarium.js';
import { grantCoins, spendCoins, walletSummary } from '../src/services/coins.js';
import {
  keepCatch,
  loadTackle,
  recordBoat,
  recordCatch,
  treasureLeft,
  useBait,
} from '../src/services/fishing.js';
import { grantItem, setLoadout } from '../src/services/inventory.js';
import { purchase, storeListing } from '../src/services/store.js';

/**
 * ひろばの実績（rnakaa/family-tree#29）を、本物の PostgreSQL で確かめる。
 * 出来事を流して、とれた段階とコインを見る。
 */
const app = createApp();
const origin = new URL(env().APP_URL).origin;

interface Account {
  id: string;
  cookie: string;
}

async function account(): Promise<Account> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `achieve-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'familytree-achieve';
  await auth.api.signUpEmail({ body: { email, password, name: '実績', locale: 'ja' } });
  const [created] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));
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

async function tiers(userId: string, id: string): Promise<string[]> {
  const rows = await getDb()
    .select({ tier: schema.plazaAchievements.tier })
    .from(schema.plazaAchievements)
    .where(
      and(
        eq(schema.plazaAchievements.userId, userId),
        eq(schema.plazaAchievements.achievementId, id),
      ),
    );
  return rows.map((row) => row.tier).sort();
}

async function stat(userId: string, key: string): Promise<number> {
  const [row] = await getDb()
    .select({ value: schema.plazaStats.value })
    .from(schema.plazaStats)
    .where(and(eq(schema.plazaStats.userId, userId), eq(schema.plazaStats.key, key)));
  return row?.value ?? 0;
}

afterAll(async () => {
  await closeDb();
});

describe('実績の数え方と、とったときの報酬（#29）', () => {
  it('はじめての身ぶりで「こんにちは」をとり、報酬は一度だけ入る', async () => {
    const who = await account();
    const db = getDb();
    const unlocked = await recordStats(db, who.id, [{ key: 'emotes', add: 1 }]);
    expect(unlocked).toEqual([{ id: 'hello', tier: 'bronze', coins: 10 }]);
    expect((await walletSummary(db, who.id)).balance).toBe(10);
    // もう一度数えても、同じ段階はもうとってある。
    expect(await recordStats(db, who.id, [{ key: 'emotes', add: 1 }])).toEqual([]);
    expect(await stat(who.id, 'emotes')).toBe(2);
    expect((await walletSummary(db, who.id)).balance).toBe(10);
  });

  it('段階を飛びこえたら、下の段階もいっしょにとれる（お散歩：1 km・10 km）', async () => {
    const who = await account();
    const unlocked = await recordStats(getDb(), who.id, [{ key: 'walk_m', add: 12_345 }]);
    expect(unlocked.map((entry) => entry.tier)).toEqual(['bronze', 'silver']);
    expect((await walletSummary(getDb(), who.id)).balance).toBe(60);
  });

  it('いちばん大きな値だけ残す物と、同じものを二度数えない物', async () => {
    const who = await account();
    const db = getDb();
    await recordStats(db, who.id, [{ key: 'crowd', max: 3 }]);
    await recordStats(db, who.id, [{ key: 'crowd', max: 2 }]);
    expect(await stat(who.id, 'crowd')).toBe(3);
    await recordStats(db, who.id, [
      { key: 'portals', member: 'chess' },
      { key: 'portals', member: 'chess' },
      { key: 'portals', member: 'trolley' },
    ]);
    await recordStats(db, who.id, [{ key: 'portals', member: 'chess' }]);
    expect(await stat(who.id, 'portals')).toBe(2);
  });

  it('同じ出来事で同時に2回数えても、報酬は一度しか払わない', async () => {
    const who = await account();
    const db = getDb();
    await getDb().insert(schema.plazaStats).values({ userId: who.id, key: 'bubbles', value: 1 });
    await Promise.all([evaluate(db, who.id, ['bubbles']), evaluate(db, who.id, ['bubbles'])]);
    expect(await tiers(who.id, 'first-words')).toEqual(['bronze']);
    expect((await walletSummary(db, who.id)).balance).toBe(10);
  });

  it('財布がいっぱいなら、報酬は入るぶんだけ', async () => {
    const who = await account();
    const db = getDb();
    await getDb()
      .insert(schema.plazaWallets)
      .values({ userId: who.id, balance: WALLET_MAX - 3 })
      .onConflictDoUpdate({
        target: schema.plazaWallets.userId,
        set: { balance: WALLET_MAX - 3 },
      });
    const [unlock] = await recordStats(db, who.id, [{ key: 'visits', add: 1 }]);
    expect(unlock).toEqual({ id: 'first-visit', tier: 'bronze', coins: 3 });
  });
});

describe('出来事ごとの実績（#29）', () => {
  const board = (userId: string, opponentId: string, extra: Partial<RewardClaim> = {}) =>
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
    }) as RewardClaim;

  it('大みそかの花火の時間にひろばにいると「年越し」に数える（#40）', async () => {
    const who = await account();
    const keys = async (iso: string) =>
      (await presenceUpdates(getDb(), who.id, new Date(iso))).map((update) => update.key);
    // 日本時間の12月31日23時30分・1月1日0時10分は花火の時間。1月1日1時は終わっている。
    expect(await keys('2140-12-31T14:30:00Z')).toContain('nye_fireworks');
    expect(await keys('2140-12-31T15:10:00Z')).toContain('nye_fireworks');
    expect(await keys('2140-12-31T16:00:00Z')).not.toContain('nye_fireworks');
    expect(await keys('2140-12-30T14:30:00Z')).not.toContain('nye_fireworks');
  });

  it('対局：初勝利・連勝・無傷の勝利・成り上がり・電光石火。すぐ終わった対局は数えない', async () => {
    const who = await account();
    const db = getDb();
    const rival = randomUUID();
    await recordGame(db, board(who.id, rival, { moves: 3 }));
    expect(await stat(who.id, 'games_played')).toBe(0);
    await recordGame(db, board(who.id, rival, { flawless: true }));
    await recordGame(db, board(who.id, rival));
    await recordGame(db, board(who.id, rival, { game: 'chess', moves: 36, promoted: true }));
    expect(await tiers(who.id, 'first-win-checkers')).toEqual(['bronze']);
    expect(await tiers(who.id, 'flawless')).toEqual(['gold']);
    expect(await tiers(who.id, 'streak')).toEqual(['bronze']);
    expect(await tiers(who.id, 'first-win-chess')).toEqual(['bronze']);
    expect(await tiers(who.id, 'promotion')).toEqual(['bronze']);
    expect(await tiers(who.id, 'lightning')).toEqual(['silver']);
    // 負けると、いまの連勝は0に戻る（いちばん長い連勝は残る）。
    await recordGame(db, board(who.id, rival, { result: 'loss' }));
    await recordGame(db, board(who.id, rival));
    expect(await stat(who.id, 'streak_now')).toBe(1);
    expect(await stat(who.id, 'win_streak')).toBe(3);
    expect(await stat(who.id, 'played_with')).toBe(1);
  });

  it('トロッコ：ゴール・全問正解・乗った人数と、いっしょに遊んだ人', async () => {
    const who = await account();
    const riders = [who.id, randomUUID(), randomUUID()];
    await recordGame(getDb(), {
      kind: 'trolley',
      userId: who.id,
      correct: 5,
      rounds: 5,
      goal: true,
      riders,
      key: `test:${randomUUID()}`,
    });
    expect(await tiers(who.id, 'first-goal-trolley')).toEqual(['bronze']);
    expect(await tiers(who.id, 'quiz-master')).toEqual(['bronze']);
    expect(await stat(who.id, 'trolley_riders')).toBe(3);
    expect(await stat(who.id, 'played_with')).toBe(2);
  });

  it('プレゼント：贈った人と、もらった人の両方に数える', async () => {
    const giver = await account();
    const receiver = await account();
    await recordGift(getDb(), { from: giver.id, to: receiver.id });
    expect(await tiers(giver.id, 'first-gift')).toEqual(['bronze']);
    expect(await stat(giver.id, 'gift_to')).toBe(1);
    expect(await stat(receiver.id, 'gift_from')).toBe(1);
  });

  it('持ち物とコインから数える物（服の数・期間限定・貯金）', async () => {
    const who = await account();
    const db = getDb();
    await grantItem(db, who.id, 'beanie-maple', 'purchase');
    await getDb()
      .insert(schema.plazaWallets)
      .values({ userId: who.id, balance: 6000 })
      .onConflictDoUpdate({ target: schema.plazaWallets.userId, set: { balance: 6000 } });
    await syncCollection(db, who.id);
    // 最初から持っている7着と、買った1着。
    expect(await stat(who.id, 'wear_owned')).toBe(8);
    expect(await tiers(who.id, 'limited')).toEqual(['bronze']);
    expect(await tiers(who.id, 'piggy-bank')).toEqual(['silver']);
  });

  it('実績ができる前のこと（アバター・買い物・プレゼント）も、記録から一度だけ数える', async () => {
    const who = await account();
    const friend = await account();
    const db = getDb();
    await db
      .insert(schema.plazaAvatars)
      .values({ userId: who.id, config: {} as never })
      .onConflictDoNothing();
    await grantCoins(db, who.id, 500, 'admin');
    await spendCoins(db, who.id, 20, 'purchase', { ref: 'bait-worm' });
    await db.insert(schema.plazaGifts).values({
      fromUserId: who.id,
      toUserId: friend.id,
      itemId: 'straw-hat',
      message: '',
      kind: 'free',
      giftDay: '2020-01-01',
    });
    await syncCollection(db, who.id);
    await syncCollection(db, who.id);
    expect(await stat(who.id, 'avatar_saved')).toBe(1);
    expect(await stat(who.id, 'purchases')).toBe(1);
    expect(await stat(who.id, 'gifts_sent')).toBe(1);
    expect(await stat(who.id, 'gift_to')).toBe(1);
    expect(await tiers(who.id, 'my-face')).toEqual(['bronze']);
    expect(await tiers(who.id, 'shopping')).toEqual(['bronze']);
    expect(await tiers(who.id, 'first-gift')).toEqual(['bronze']);
    // もらった側にも数える。
    await syncCollection(db, friend.id);
    expect(await stat(friend.id, 'gift_from')).toBe(1);
  });

  it('まとめて書く係は、足す数の端数を次へ持ち越す', async () => {
    const who = await account();
    const writes: StatUpdate[][] = [];
    const buffer = new StatBuffer(async (_userId, updates) => {
      writes.push(updates);
    });
    buffer.add(who.id, [{ key: 'walk_m', add: 0.6 }]);
    buffer.add(who.id, [
      { key: 'walk_m', add: 0.7 },
      { key: 'met', member: 'a' },
    ]);
    await buffer.flush();
    buffer.add(who.id, [{ key: 'walk_m', add: 0.8 }]);
    await buffer.flush(who.id);
    expect(writes).toEqual([
      [
        { key: 'met', member: 'a' },
        { key: 'walk_m', add: 1 },
      ],
      [{ key: 'walk_m', add: 1 }],
    ]);
  });
});

describe('実績の一覧と名札の飾り（#29）', () => {
  it('一覧に数える物・とった段階が出る。とった実績だけを、3つまで飾れる', async () => {
    const who = await account();
    const db = getDb();
    await recordStats(db, who.id, [
      { key: 'emotes', add: 1 },
      { key: 'bubbles', add: 1 },
      { key: 'visits', add: 1 },
      { key: 'avatar_saved', add: 1 },
      { key: 'walk_m', add: 42_195 },
    ]);
    const listed = (await (await api('/plaza/achievements', who)).json()) as {
      stats: Record<string, number>;
      unlocked: { id: string; tier: string }[];
      everyone: number;
    };
    expect(listed.stats.walk_m).toBe(42_195);
    expect(listed.unlocked).toContainEqual(expect.objectContaining({ id: 'walker', tier: 'gold' }));
    expect(listed.everyone).toBeGreaterThan(0);

    const saved = await api('/plaza/profile', who, {
      method: 'PUT',
      body: JSON.stringify({ badges: ['walker', 'hello'], title: 'walker:gold' }),
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      badges: [
        { id: 'walker', tier: 'gold' },
        { id: 'hello', tier: 'bronze' },
      ],
      title: 'walker:gold',
    });
    // 4つは飾れない・とっていない実績は飾れない・称号のない段階は選べない。
    await expect(
      saveProfile(db, who.id, {
        badges: ['walker', 'hello', 'first-words', 'first-visit'],
        title: null,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'badges_too_many' });
    await expect(
      saveProfile(db, who.id, { badges: ['flawless'], title: null }),
    ).rejects.toMatchObject({ code: 'badge_locked' });
    await expect(
      saveProfile(db, who.id, { badges: [], title: 'walker:bronze' }),
    ).rejects.toMatchObject({ code: 'title_locked' });
    expect(achievementById('walker')?.steps[2]?.title?.ja).toBe('マラソンランナー');
  });
});

describe('釣った魚の記録（#33・#34）', () => {
  it('初めて釣った種類ならコインが入り、同じ種類の2匹目からは入らない。実績も数える', async () => {
    const who = await account();
    const db = getDb();
    const claim = {
      userId: who.id,
      species: 'flatfish',
      kind: 'fish' as const,
      rarity: 'uncommon' as const,
      length: 45,
      weight: 1093,
      at: Date.now(),
    };
    const first = await recordCatch(db, claim);
    expect(first).toMatchObject({ first: true, coins: 25, prize: null });
    const second = await recordCatch(db, { ...claim, length: 52 });
    expect(second).toMatchObject({ first: false, coins: 0 });
    expect(await stat(who.id, 'fish_caught')).toBe(2);
    expect(await stat(who.id, 'fish_uncommon')).toBe(2);
    expect(await stat(who.id, 'dex')).toBe(1);
    expect(await tiers(who.id, 'first-fish')).toEqual(['bronze']);
    expect(await tiers(who.id, 'catch-uncommon')).toEqual(['bronze']);

    // とっておく魚は、本人の魚だけ変えられる。
    const other = await account();
    await keepCatch(db, other.id, first.id, true);
    await keepCatch(db, who.id, second.id, true);
    const rows = await db
      .select({ id: schema.plazaCatches.id, kept: schema.plazaCatches.kept })
      .from(schema.plazaCatches)
      .where(eq(schema.plazaCatches.userId, who.id));
    expect(rows.find((row) => row.id === first.id)?.kept).toBeNull();
    expect(rows.find((row) => row.id === second.id)?.kept).toBe(true);
  });

  it('はずれは記録するだけで、コインも図鑑もない。長靴は、ひみつの実績になる', async () => {
    const who = await account();
    const db = getDb();
    const boot = await recordCatch(db, {
      userId: who.id,
      species: 'boot',
      kind: 'junk',
      rarity: 'common',
      length: 28,
      weight: 768,
      at: Date.now(),
    });
    expect(boot).toMatchObject({ coins: 0, record: false, prize: null });
    expect(await stat(who.id, 'fish_caught')).toBe(0);
    expect(await stat(who.id, 'dex')).toBe(0);
    expect(await stat(who.id, 'boots')).toBe(1);
    expect(await tiers(who.id, 'boot')).toEqual(['bronze']);
  });

  it('宝箱は、1日1個まで開けられる（2個目は空っぽ）', async () => {
    const who = await account();
    const db = getDb();
    const chest = {
      userId: who.id,
      species: 'treasure-chest',
      kind: 'treasure' as const,
      rarity: 'rare' as const,
      length: 40,
      weight: 3200,
      at: Date.now(),
    };
    expect(await treasureLeft(db, who.id)).toBe(true);
    const opened = await recordCatch(db, chest);
    expect(opened.prize).not.toBeNull();
    expect(await treasureLeft(db, who.id)).toBe(false);
    const empty = await recordCatch(db, chest);
    expect(empty.prize).toBeNull();
  });

  it('家族の記録：その種類で、家族のだれよりも大きい魚を釣ると記録になり、図鑑に名前が出る', async () => {
    const db = getDb();
    const alice = await account();
    const bob = await account();
    // ほかのテストと混ざらない種類で確かめる。
    const species = `test-fish-${randomUUID().slice(0, 8)}`;
    const claim = (userId: string, length: number) => ({
      userId,
      species,
      kind: 'fish' as const,
      rarity: 'common' as const,
      length,
      weight: length * 10,
      at: Date.now(),
    });
    expect((await recordCatch(db, claim(alice.id, 40))).record).toBe(true);
    expect((await recordCatch(db, claim(bob.id, 35))).record).toBe(false);
    expect((await recordCatch(db, claim(bob.id, 50))).record).toBe(true);
    expect((await recordCatch(db, claim(bob.id, 20))).record).toBe(false);

    const response = await api('/plaza/fishing/dex', bob);
    expect(response.status).toBe(200);
    const dex = (await response.json()) as {
      mine: { species: string; count: number; biggest: { length: number } }[];
      records: { species: string; length: number; userId: string; name: string }[];
    };
    expect(dex.mine.find((entry) => entry.species === species)).toMatchObject({
      count: 3,
      biggest: { length: 50 },
    });
    expect(dex.records.find((entry) => entry.species === species)).toMatchObject({
      length: 50,
      userId: bob.id,
    });
  });
});

describe('釣り道具とエサ（#35）', () => {
  it('選んである道具のうち、本当に持っている物だけを使う', async () => {
    const who = await account();
    const db = getDb();
    // 持っていない竿を、選んだことにしてみる（画面からは選べないが、念のため）。
    await db.insert(schema.plazaLoadout).values({ userId: who.id, slot: 'rod', itemId: 'rod-pro' });
    expect((await loadTackle(db, who.id)).tackle.gear.castDistance).toBe(15);
    // 竹の竿を手に入れて選ぶと、遠くまで投げられる。
    await grantItem(db, who.id, 'rod-bamboo', 'purchase');
    await setLoadout(db, who.id, 'rod', 'rod-bamboo');
    const loaded = await loadTackle(db, who.id);
    expect(loaded.tackle.gear.castDistance).toBe(22);
    // エサを持っていなければ、ただのミミズ。
    expect(loaded.bait).toBeNull();
    expect(loaded.tackle).toMatchObject({ bait: 'worm', lure: 0.8 });
  });

  it('エサは1回投げるごとに1つ使い、なくなると、ただのミミズになる', async () => {
    const who = await account();
    const db = getDb();
    await grantItem(db, who.id, 'bait-squid', 'purchase', { quantity: 2 });
    await setLoadout(db, who.id, 'bait', 'bait-squid');
    const loaded = await loadTackle(db, who.id);
    expect(loaded.bait).toEqual({ itemId: 'bait-squid', count: 2 });
    expect(loaded.tackle).toMatchObject({ bait: 'squid', lure: 1.6 });
    expect(await useBait(db, who.id, 'bait-squid')).toBe(true);
    expect(await useBait(db, who.id, 'bait-squid')).toBe(true);
    expect(await useBait(db, who.id, 'bait-squid')).toBe(false);
    expect((await loadTackle(db, who.id)).bait).toBeNull();
  });

  it('釣り道具はお店で段階ごとの値段で買え、金の竿は売っていない', async () => {
    const who = await account();
    const db = getDb();
    await grantCoins(db, who.id, 1000, 'admin', { key: `test:tackle:${who.id}` });
    const bought = await purchase(db, who.id, {
      itemId: 'reel-spin',
      quantity: 1,
      key: `buy:${randomUUID()}`,
    });
    expect(bought).toMatchObject({ spent: 300 });
    await expect(
      purchase(db, who.id, { itemId: 'rod-gold', quantity: 1, key: `buy:${randomUUID()}` }),
    ).rejects.toMatchObject({ status: 409 });
    await setLoadout(db, who.id, 'reel', 'reel-spin');
    expect((await loadTackle(db, who.id)).tackle.gear.clickPower).toBe(1.15);
  });
});

describe('みんなで沖へ（#36）', () => {
  it('大物を手伝った人には少しのコインが入り、2人とも「力を合わせて」に数える', async () => {
    const db = getDb();
    const angler = await account();
    const helper = await account();
    await recordCatch(db, {
      userId: angler.id,
      species: 'bluefin-tuna',
      kind: 'fish',
      rarity: 'epic',
      length: 180,
      weight: 116_640,
      at: Date.now(),
      helpers: [helper.id],
    });
    // 手伝ったおまけ（実績の報酬は別に入る）。
    const [help] = await db
      .select({ total: sql<number>`coalesce(sum(${schema.plazaCoinLedger.delta}), 0)::int` })
      .from(schema.plazaCoinLedger)
      .where(
        and(
          eq(schema.plazaCoinLedger.userId, helper.id),
          eq(schema.plazaCoinLedger.reason, 'fishing'),
        ),
      );
    expect(help?.total).toBe(10);
    expect(await stat(angler.id, 'coop_fish')).toBe(1);
    expect(await stat(helper.id, 'coop_fish')).toBe(1);
    expect(await tiers(helper.id, 'teamwork')).toEqual(['silver']);
    // ボートで沖に出ると、乗った人みんなの「沖へ」に数える。
    await recordBoat(db, [angler.id, helper.id]);
    expect(await tiers(angler.id, 'offshore')).toEqual(['bronze']);
  });
});

describe('みんなの水槽（#37）', () => {
  /** とっておいた（または、はなした）魚を1匹つくる。 */
  async function caught(userId: string, species: string, length: number, keep: boolean) {
    const db = getDb();
    const record = await recordCatch(db, {
      userId,
      species,
      kind: 'fish',
      rarity: 'common',
      length,
      weight: length * 10,
      at: Date.now(),
    });
    await keepCatch(db, userId, record.id, keep);
    return record.id;
  }

  it('とっておいた自分の魚を区画に飾れて、みんなの水槽に名前つきで出る。飾りかえ・外すこともできる', async () => {
    const db = getDb();
    const who = await account();
    const other = await account();
    const goby = await caught(who.id, 'goby', 12, true);
    const released = await caught(who.id, 'sardine', 15, false);
    const theirs = await caught(other.id, 'wrasse', 20, true);

    const before = await myTank(db, who.id);
    expect(before.capacity).toBe(5);
    expect(before.candidates.map((entry) => entry.catchId)).toEqual([goby]);

    const shown = await displayFish(db, who.id, 0, goby);
    expect(shown.displayed).toMatchObject([{ slot: 0, catchId: goby, species: 'goby' }]);
    expect(shown.candidates).toEqual([]);
    const section = (await aquarium(db)).find((entry) => entry.userId === who.id);
    expect(section).toMatchObject({ capacity: 5, fish: [{ slot: 0, species: 'goby' }] });
    expect(await stat(who.id, 'aquarium')).toBe(1);

    // 同じ魚をほかの区画へ動かすと、前の区画は空く。
    const moved = await displayFish(db, who.id, 3, goby);
    expect(moved.displayed.map((fish) => fish.slot)).toEqual([3]);
    // はなした魚・ほかの人の魚・区画の外は、飾れない。
    await expect(displayFish(db, who.id, 1, released)).rejects.toMatchObject({ status: 409 });
    await expect(displayFish(db, who.id, 1, theirs)).rejects.toMatchObject({ status: 409 });
    await expect(displayFish(db, who.id, 5, goby)).rejects.toMatchObject({ status: 422 });
    // 外すと、また候補にもどる。
    const cleared = await displayFish(db, who.id, 3, null);
    expect(cleared.displayed).toEqual([]);
    expect(cleared.candidates.map((entry) => entry.catchId)).toEqual([goby]);
  });

  it('水槽の拡張を買うと飾れる数が1つふえ、買うたびに値段が上がる。最大の10匹になったら、もう買えない', async () => {
    const db = getDb();
    const who = await account();
    await grantCoins(db, who.id, 30_000, 'admin', { key: `test:tank:${who.id}` });
    const priceNow = async () =>
      (await storeListing(db, who.id)).items.find((entry) => entry.itemId === 'aquarium-slot')
        ?.price;
    expect(await priceNow()).toBe(8000);
    const first = await purchase(db, who.id, {
      itemId: 'aquarium-slot',
      quantity: 1,
      key: `buy:${randomUUID()}`,
    });
    expect(first.spent).toBe(8000);
    expect((await myTank(db, who.id)).capacity).toBe(6);
    expect(await priceNow()).toBe(12_000);
    // 残りの拡張を持たせて、最大（10匹）にする。
    await grantItem(db, who.id, 'aquarium-slot', 'admin', { quantity: 4 });
    expect((await myTank(db, who.id)).capacity).toBe(10);
    expect(await priceNow()).toBeUndefined();
    await expect(
      purchase(db, who.id, { itemId: 'aquarium-slot', quantity: 1, key: `buy:${randomUUID()}` }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
