import { randomUUID } from 'node:crypto';
import { BOUQUETS_PER_DAY, type GardenBed, SLEEP_AFTER_DAYS, varietyOf } from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import {
  crossBeds,
  cutBed,
  gardenView,
  giveBouquet,
  meetVisitor,
  plantSeed,
  waterBed,
} from '../src/services/garden.js';
import { grantItem } from '../src/services/inventory.js';

/** みんなの花壇（rnakaa/family-tree#45）を、本物の PostgreSQL で確かめる。 */

afterAll(async () => {
  await closeDb();
});

interface Account {
  id: string;
  name: string;
}

async function account(name: string): Promise<Account> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `garden-${randomUUID().slice(0, 8)}@example.com`;
  await auth.api.signUpEmail({
    body: { email, password: 'familytree-garden', name, locale: 'ja' },
  });
  const [row] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));
  return { id: row!.id, name };
}

/** 家系図の人を1人足す（あれば、その人のアカウントとつなぐ）。 */
async function person(
  given: string,
  options: {
    owner?: Account;
    birth?: { year: number; month: number; day: number };
    living?: boolean;
  } = {},
): Promise<string> {
  const [row] = await getDb()
    .insert(schema.persons)
    .values({
      familyName: '花田',
      givenName: given,
      isLiving: options.living ?? true,
      birthDate: options.birth
        ? { ...options.birth, qualifier: 'exact', calendar: 'gregorian' }
        : null,
    })
    .returning({ id: schema.persons.id });
  if (options.owner) {
    await getDb()
      .update(schema.user)
      .set({ personId: row!.id })
      .where(eq(schema.user.id, options.owner.id));
  }
  return row!.id;
}

async function bedOf(userId: string, personId: string, now: Date): Promise<GardenBed | undefined> {
  const view = await gardenView(getDb(), userId, now, 'ja');
  return view.beds.find((bed) => bed.personId === personId);
}

async function notices(userId: string) {
  return getDb()
    .select({ payload: schema.plazaNotices.payload })
    .from(schema.plazaNotices)
    .where(and(eq(schema.plazaNotices.userId, userId), eq(schema.plazaNotices.kind, 'garden')))
    .orderBy(schema.plazaNotices.createdAt);
}

async function stat(userId: string, key: string): Promise<number> {
  const [row] = await getDb()
    .select({ value: schema.plazaStats.value })
    .from(schema.plazaStats)
    .where(and(eq(schema.plazaStats.userId, userId), eq(schema.plazaStats.key, key)));
  return row?.value ?? 0;
}

/** 日本時間のその日の昼。 */
const noon = (day: string) => new Date(`${day}T12:00:00+09:00`);

describe('みんなの花壇（#45）', () => {
  it('生きている家族1人ずつに花壇がある。自分の花壇がいちばん前で、亡くなった方の花壇はない', async () => {
    const me = await account('はなこ');
    const mine = await person('はなこ', { owner: me });
    const other = await person('つぼみ');
    const gone = await person('むかし', { living: false });
    const view = await gardenView(getDb(), me.id, noon('2143-04-01'), 'ja');
    expect(view.beds[0]).toMatchObject({ personId: mine, mine: true, name: '花田 はなこ' });
    expect(view.beds.some((bed) => bed.personId === other)).toBe(true);
    expect(view.beds.some((bed) => bed.personId === gone)).toBe(false);
    expect(view.today).toBe('2143-04-01');
    expect(view.season).toBe('spring');
    // 最初の種（野の花）は、いくらでもまける。
    expect(view.seeds.find((seed) => seed.flower === 'wild')).toMatchObject({ count: null });
  });

  it('種をまくと、だれでも1日1回水をやれ、水をもらった日の数で育って咲く', async () => {
    const owner = await account('さくら');
    const friend = await account('ひまり');
    const bed = await person('さくら', { owner });
    await plantSeed(getDb(), friend.id, bed, 'wild', noon('2143-05-01'), 'ja');

    // 1日目：2人が水をやる（それぞれ1回まで。同じ日の2回目は断る）。
    const first = await waterBed(getDb(), friend, bed, noon('2143-05-01'), 'ja');
    expect(first.bed.plant?.growth).toMatchObject({ stage: 'sprout', wateredDays: 1 });
    await expect(waterBed(getDb(), friend, bed, noon('2143-05-01'), 'ja')).rejects.toMatchObject({
      status: 409,
      code: 'already_watered',
    });
    const minuteLater = new Date(noon('2143-05-01').getTime() + 60_000);
    const both = await waterBed(getDb(), owner, bed, minuteLater, 'ja');
    // 同じ日に何人が水をやっても、育つのは1日ぶん。
    expect(both.bed.plant?.growth.wateredDays).toBe(1);
    expect(both.bed.wateredToday.map((entry) => entry.name)).toEqual(['ひまり', 'さくら']);
    expect(both.bed.wateredByMe).toBe(true);

    // 2日目はつぼみ、3日目に咲く（野の花は3日）。
    const second = await waterBed(getDb(), friend, bed, noon('2143-05-02'), 'ja');
    expect(second.bed.plant?.growth.stage).toBe('bud');
    expect(second.bloomed).toBe(false);
    const third = await waterBed(getDb(), friend, bed, noon('2143-05-03'), 'ja');
    expect(third.bloomed).toBe(true);
    expect(third.bed.plant?.growth).toMatchObject({ stage: 'bloom', daysLeft: 0 });
    // 同じ日に、ほかの人が水をやっても、もう一度「咲いた」にはならない。
    const again = await waterBed(getDb(), owner, bed, noon('2143-05-03'), 'ja');
    expect(again.bloomed).toBe(false);

    // 持ち主には「水をくれました」（自分でやった分は知らせない）。咲いたら持ち主へ知らせる
    // （植えたのは水をやった本人なので、その人には知らせない）。
    const told = await notices(owner.id);
    expect(told.filter((notice) => notice.payload.event === 'watered')).toHaveLength(3);
    expect(told.filter((notice) => notice.payload.event === 'bloomed')).toHaveLength(1);
    expect(told[0]?.payload).toMatchObject({
      event: 'watered',
      by: { id: friend.id, name: 'ひまり' },
      person: { id: bed },
      flower: 'wild',
      own: true,
    });
    expect(told.find((notice) => notice.payload.event === 'bloomed')?.payload).toMatchObject({
      own: true,
    });
    expect(await notices(friend.id)).toHaveLength(0);
    expect(await stat(friend.id, 'garden_waters')).toBe(3);
    expect(await stat(friend.id, 'garden_beds')).toBe(1);
    expect(await stat(friend.id, 'garden_blooms')).toBe(1);
    expect(await stat(friend.id, 'garden_plants')).toBe(1);
  });

  it('咲いたら、持ち主と植えた人に知らせる（水をやった本人には知らせない）', async () => {
    const owner = await account('ぬし');
    const planter = await account('まくひと');
    const waterer = await account('みずやり');
    const bed = await person('ぬし', { owner });
    await plantSeed(getDb(), planter.id, bed, 'wild', noon('2143-11-01'), 'ja');
    for (const day of ['01', '02', '03']) {
      await waterBed(getDb(), waterer, bed, noon(`2143-11-${day}`), 'ja');
    }
    const bloomedFor = async (who: Account) =>
      (await notices(who.id))
        .filter((notice) => notice.payload.event === 'bloomed')
        .map((notice) => notice.payload.own);
    expect(await bloomedFor(owner)).toEqual([true]);
    expect(await bloomedFor(planter)).toEqual([false]);
    expect(await bloomedFor(waterer)).toEqual([]);
    expect(await stat(planter.id, 'garden_blooms')).toBe(1);
    expect(await stat(waterer.id, 'garden_blooms')).toBe(0);
  });

  it('水をもらえない日が続くと眠り、水をやると起きる（枯れない）', async () => {
    const gardener = await account('みどり');
    const bed = await person('ねむ');
    await plantSeed(getDb(), gardener.id, bed, 'wild', noon('2143-06-01'), 'ja');
    await waterBed(getDb(), gardener, bed, noon('2143-06-01'), 'ja');
    const later = `2143-06-${String(1 + SLEEP_AFTER_DAYS).padStart(2, '0')}`;
    expect((await bedOf(gardener.id, bed, noon(later)))?.plant?.growth).toMatchObject({
      stage: 'sprout',
      sleeping: true,
    });
    const woke = await waterBed(getDb(), gardener, bed, noon(later), 'ja');
    expect(woke.woke).toBe(true);
    expect(woke.bed.plant?.growth).toMatchObject({ sleeping: false, wateredDays: 2 });
  });

  it('空いた花壇には水をやれない。植わっている花壇を植えかえられるのは、持ち主と植えた人だけ', async () => {
    const owner = await account('もちぬし');
    const planter = await account('うえたひと');
    const stranger = await account('とおりすがり');
    const bed = await person('もちぬし', { owner });
    const day = noon('2143-07-01');
    await expect(waterBed(getDb(), stranger, bed, day, 'ja')).rejects.toMatchObject({
      status: 409,
      code: 'bed_empty',
    });
    await plantSeed(getDb(), planter.id, bed, 'wild', day, 'ja');
    expect((await bedOf(stranger.id, bed, day))?.canPlant).toBe(false);
    await expect(plantSeed(getDb(), stranger.id, bed, 'wild', day, 'ja')).rejects.toMatchObject({
      status: 403,
      code: 'bed_taken',
    });
    expect((await bedOf(owner.id, bed, day))?.canPlant).toBe(true);
    await plantSeed(getDb(), planter.id, bed, 'wild', day, 'ja');
    const replanted = await plantSeed(getDb(), owner.id, bed, 'wild', day, 'ja');
    expect(replanted.plant?.plantedBy?.id).toBe(owner.id);
    // 家系図にいない人の花壇はない。
    await expect(
      plantSeed(getDb(), owner.id, randomUUID(), 'wild', day, 'ja'),
    ).rejects.toMatchObject({ status: 404, code: 'bed_not_found' });
  });

  it('お店の種は1つずつ使い、なければまけない。植えかえると、水やりは最初から数える', async () => {
    const gardener = await account('たねや');
    const bed = await person('たねや', { owner: gardener });
    const day = noon('2143-08-01');
    await expect(plantSeed(getDb(), gardener.id, bed, 'rose', day, 'ja')).rejects.toMatchObject({
      status: 409,
      code: 'items_short',
    });
    await grantItem(getDb(), gardener.id, 'seed-rose', 'purchase');
    await plantSeed(getDb(), gardener.id, bed, 'wild', day, 'ja');
    await waterBed(getDb(), gardener, bed, day, 'ja');
    const rose = await plantSeed(getDb(), gardener.id, bed, 'rose', noon('2143-08-02'), 'ja');
    expect(rose.plant).toMatchObject({ flower: 'rose', growth: { stage: 'seed', wateredDays: 0 } });
    const view = await gardenView(getDb(), gardener.id, noon('2143-08-02'), 'ja');
    expect(view.seeds.find((seed) => seed.flower === 'rose')).toMatchObject({
      itemId: 'seed-rose',
      count: 0,
    });
    await expect(plantSeed(getDb(), gardener.id, bed, 'lily', day, 'ja')).rejects.toMatchObject({
      status: 422,
    });
  });

  it('誕生日の人の花壇には、その日だけ特別な花が咲く', async () => {
    const viewer = await account('みるひと');
    const bed = await person('たんじょう', { birth: { year: 1990, month: 9, day: 12 } });
    expect((await bedOf(viewer.id, bed, noon('2143-09-12')))?.birthday).toBe(true);
    expect((await bedOf(viewer.id, bed, noon('2143-09-13')))?.birthday).toBe(false);
  });

  it('画面からは、庭を見て、種をまき、水をやれる（日付は開発用に選べる）', async () => {
    const app = createApp();
    const origin = new URL(env().APP_URL).origin;
    await getDb().execute(sql`delete from "rateLimit"`);
    const email = `garden-${randomUUID().slice(0, 8)}@example.com`;
    const password = 'familytree-garden';
    await auth.api.signUpEmail({ body: { email, password, name: 'がめん', locale: 'ja' } });
    const signIn = await app.request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ email, password }),
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const call = (path: string, init: RequestInit = {}) =>
      app.request(`http://localhost/api/v1${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', origin, cookie },
      });
    const bed = await person('がめん');
    const view = await call('/plaza/garden?date=2143-10-01');
    expect(view.status).toBe(200);
    const body = (await view.json()) as { today: string; beds: GardenBed[] };
    expect(body.today).toBe('2143-10-01');
    expect(body.beds.some((entry) => entry.personId === bed)).toBe(true);

    const planted = await call(`/plaza/garden/${bed}/plant?date=2143-10-01`, {
      method: 'POST',
      body: JSON.stringify({ flower: 'wild' }),
    });
    expect(planted.status).toBe(200);
    const watered = await call(`/plaza/garden/${bed}/water?date=2143-10-01`, { method: 'POST' });
    expect(watered.status).toBe(200);
    expect(((await watered.json()) as { bed: GardenBed }).bed.wateredByMe).toBe(true);
    const twice = await call(`/plaza/garden/${bed}/water?date=2143-10-01`, { method: 'POST' });
    expect(twice.status).toBe(409);
    const refused = (await twice.json()) as { error: { code: string; message: string } };
    expect(refused.error.code).toBe('already_watered');
    expect(refused.error.message).toContain('今日はもう');
    expect((await call('/plaza/garden/not-a-person/water', { method: 'POST' })).status).toBe(422);
  });
});

/** 種をまいて、野の花が咲くまで（3日）水をやる。random で色を決める。 */
async function bloomWild(gardener: Account, bed: string, month: string, random: () => number) {
  await plantSeed(getDb(), gardener.id, bed, 'wild', noon(`${month}-01`), 'ja');
  await waterBed(getDb(), gardener, bed, noon(`${month}-01`), 'ja', random);
  await waterBed(getDb(), gardener, bed, noon(`${month}-02`), 'ja', random);
  return waterBed(getDb(), gardener, bed, noon(`${month}-03`), 'ja', random);
}
async function coinRows(userId: string): Promise<number> {
  return getDb().$count(schema.plazaCoinLedger, eq(schema.plazaCoinLedger.userId, userId));
}
const FIRST_COMMON = () => 0.9;
/** 1回目の数で「ふつう」になり、2回目の数で最初の色になる。 */
const sequence = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length]!;
};

describe('花壇の色・花束・かけ合わせ（#45）', () => {
  it('色は咲いてはじめてわかる。摘むとかごに入り、株は残って、また咲く', async () => {
    const owner = await account('つみて');
    const stranger = await account('よそのひと');
    const bed = await person('つみて', { owner });
    await plantSeed(getDb(), owner.id, bed, 'wild', noon('2144-04-01'), 'ja');
    await waterBed(getDb(), owner, bed, noon('2144-04-01'), 'ja');
    expect((await bedOf(owner.id, bed, noon('2144-04-01')))?.plant?.variety).toBeNull();
    await expect(cutBed(getDb(), owner.id, bed, noon('2144-04-01'), 'ja')).rejects.toMatchObject({
      code: 'not_blooming',
    });
    await waterBed(getDb(), owner, bed, noon('2144-04-02'), 'ja');
    const bloomed = await waterBed(getDb(), owner, bed, noon('2144-04-03'), 'ja');
    const color = bloomed.reveal?.variety;
    expect(varietyOf('wild', color)).toBeDefined();
    expect(bloomed.bed.plant).toMatchObject({ variety: color, canCut: true, helpers: 1 });

    await expect(cutBed(getDb(), stranger.id, bed, noon('2144-04-03'), 'ja')).rejects.toMatchObject(
      {
        status: 403,
      },
    );
    const cut = await cutBed(getDb(), owner.id, bed, noon('2144-04-03'), 'ja');
    expect(cut).toMatchObject({ stem: { flower: 'wild', variety: color }, count: 3 });
    expect(cut.bed.plant).toMatchObject({
      variety: color,
      canCut: false,
      growth: { stage: 'bud', daysLeft: 1 },
    });
    // 同じ日に、もう一度は摘めない（増やす抜け道にならない）。
    await expect(cutBed(getDb(), owner.id, bed, noon('2144-04-03'), 'ja')).rejects.toMatchObject({
      code: 'not_blooming',
    });
    const view = await gardenView(getDb(), owner.id, noon('2144-04-03'), 'ja');
    expect(view.basket).toEqual([{ flower: 'wild', variety: color, count: 3 }]);
    expect(view.finds.some((find) => find.key === `wild:${color}`)).toBe(true);

    // 次の日の水やりで、同じ色がまた咲く。実績の「咲かせた数」は増えない。
    const again = await waterBed(getDb(), owner, bed, noon('2144-04-04'), 'ja');
    expect(again).toMatchObject({ bloomed: true, reveal: null });
    expect(again.bed.plant?.variety).toBe(color);
    expect(await stat(owner.id, 'garden_blooms')).toBe(1);
  });

  it('同時に2回摘んでも、かごに入るのは1回ぶん', async () => {
    const owner = await account('どうじ');
    const bed = await person('どうじ', { owner });
    await bloomWild(owner, bed, '2144-05', FIRST_COMMON);
    const results = await Promise.allSettled([
      cutBed(getDb(), owner.id, bed, noon('2144-05-03'), 'ja'),
      cutBed(getDb(), owner.id, bed, noon('2144-05-03'), 'ja'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const view = await gardenView(getDb(), owner.id, noon('2144-05-03'), 'ja');
    expect(view.basket.reduce((sum, stem) => sum + stem.count, 0)).toBe(3);
  });

  it('花束は、かごの花で3〜7本。家族の花壇に7日飾られ、持ち主に知らせが届く', async () => {
    const giver = await account('おくりて');
    const receiver = await account('もらいて');
    const mine = await person('おくりて', { owner: giver });
    const theirs = await person('もらいて', { owner: receiver });
    const day = noon('2144-06-03');
    const { reveal } = await bloomWild(giver, mine, '2144-06', FIRST_COMMON);
    const stem = { flower: 'wild' as const, variety: reveal!.variety };
    const give = (to: string, count: number, at = day) =>
      giveBouquet(
        getDb(),
        giver,
        to,
        { stems: Array.from({ length: count }, () => stem), message: ' ありがとう ' },
        at,
        'ja',
      );
    const coinsBefore = await coinRows(giver.id);
    // かごに花がないうちは贈れない。
    await expect(give(theirs, 3)).rejects.toMatchObject({ code: 'bouquet_stems' });
    await cutBed(getDb(), giver.id, mine, day, 'ja');
    await expect(give(theirs, 2)).rejects.toMatchObject({ code: 'bouquet_size' });
    await expect(give(mine, 3)).rejects.toMatchObject({ code: 'bouquet_self' });
    const bed = await give(theirs, 3);
    expect(bed.bouquets).toMatchObject([
      { from: { id: giver.id }, message: 'ありがとう', stems: [stem, stem, stem] },
    ]);
    expect((await gardenView(getDb(), giver.id, day, 'ja')).basket).toEqual([]);
    // 失敗したときは、かごの花は減らない（4本目がないので、全部取り消す）。
    await expect(give(theirs, 4)).rejects.toMatchObject({ code: 'bouquet_stems' });
    const told = (await notices(receiver.id)).filter((entry) => entry.payload.event === 'bouquet');
    expect(told).toHaveLength(1);
    expect((await bedOf(giver.id, theirs, noon('2144-06-09')))?.bouquets).toHaveLength(1);
    expect((await bedOf(giver.id, theirs, noon('2144-06-10')))?.bouquets).toHaveLength(0);
    // 花束を摘んで贈っても、コインは増えない。
    expect(await coinRows(giver.id)).toBe(coinsBefore);
  });

  it('花束を贈れるのは、1日に決まった数まで', async () => {
    const giver = await account('たくさん');
    const to = await person('たくさんもらう');
    await getDb()
      .insert(schema.plazaGardenStems)
      .values({ userId: giver.id, flower: 'wild', variety: 'snow', count: 20 });
    const stems = Array.from({ length: 3 }, () => ({ flower: 'wild' as const, variety: 'snow' }));
    const give = () =>
      giveBouquet(getDb(), giver, to, { stems, message: '' }, noon('2144-07-01'), 'ja');
    const results = await Promise.allSettled(
      Array.from({ length: BOUQUETS_PER_DAY + 2 }, () => give()),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
      BOUQUETS_PER_DAY,
    );
    const view = await gardenView(getDb(), giver.id, noon('2144-07-01'), 'ja');
    expect(view.bouquetsLeft).toBe(0);
    expect(view.basket[0]?.count).toBe(20 - BOUQUETS_PER_DAY * 3);
  });

  it('色ちがいをかけ合わせると、種がもらえる（1日1回）。まくと、決まっていた色が咲く', async () => {
    const gardener = await account('かけあわせ');
    const [a, b, c] = [await person('かけA'), await person('かけB'), await person('かけC')];
    // 雪しろ・はちみつ（ふつうの色）と、同じ雪しろ。
    await bloomWild(gardener, a, '2144-08', sequence(0.9, 0));
    await bloomWild(gardener, b, '2144-08', sequence(0.9, 0.99));
    await bloomWild(gardener, c, '2144-08', sequence(0.9, 0));
    const day = noon('2144-08-03');
    await expect(crossBeds(getDb(), gardener.id, a, c, day, 'ja')).rejects.toMatchObject({
      code: 'cross_mismatch',
    });
    // 0.1 < 25% なので「夢の色」。
    const seed = await crossBeds(getDb(), gardener.id, a, b, day, 'ja', () => 0.1);
    expect(seed).toEqual({ flower: 'wild' });
    await expect(crossBeds(getDb(), gardener.id, a, b, day, 'ja')).rejects.toMatchObject({
      code: 'crossed_today',
    });
    let view = await gardenView(getDb(), gardener.id, day, 'ja');
    expect(view).toMatchObject({ hybrids: [{ flower: 'wild', count: 1 }], crossedToday: true });

    const field = await person('かけD');
    await plantSeed(getDb(), gardener.id, field, 'wild', day, 'ja', true);
    await expect(
      plantSeed(getDb(), gardener.id, field, 'wild', day, 'ja', true),
    ).rejects.toMatchObject({ code: 'no_hybrid_seed' });
    // 咲くまでは、色を知らせない。
    expect((await bedOf(gardener.id, field, day))?.plant).toMatchObject({
      hybrid: true,
      variety: null,
    });
    for (const n of ['03', '04']) {
      await waterBed(getDb(), gardener, field, noon(`2144-08-${n}`), 'ja');
    }
    const bloomed = await waterBed(getDb(), gardener, field, noon('2144-08-05'), 'ja');
    expect(bloomed.reveal).toMatchObject({ flower: 'wild', variety: 'daybreak' });
    view = await gardenView(getDb(), gardener.id, noon('2144-08-05'), 'ja');
    expect(view.finds.some((find) => find.key === 'wild:daybreak')).toBe(true);
    // 植えかえると、色はまたわからなくなる。
    const replanted = await plantSeed(
      getDb(),
      gardener.id,
      field,
      'wild',
      noon('2144-08-06'),
      'ja',
    );
    expect(replanted.plant).toMatchObject({ variety: null, hybrid: false });
  });

  it('色の仕組みができる前に咲いた花にも、色が決まっていて、摘める', async () => {
    const gardener = await account('むかしから');
    const bed = await person('むかしから');
    await bloomWild(gardener, bed, '2144-09', FIRST_COMMON);
    // 前からあるデータ：色も、咲いた日もない。
    await getDb()
      .update(schema.plazaGardenBeds)
      .set({ variety: null, bloomedAt: null })
      .where(eq(schema.plazaGardenBeds.personId, bed));
    const day = noon('2144-09-04');
    const shown = (await bedOf(gardener.id, bed, day))?.plant?.variety;
    expect(varietyOf('wild', shown)?.rarity).toBe('common');
    const watered = await waterBed(getDb(), gardener, bed, day, 'ja');
    expect(watered).toMatchObject({ bloomed: false, reveal: { variety: shown } });
    const cut = await cutBed(getDb(), gardener.id, bed, day, 'ja');
    expect(cut.stem.variety).toBe(shown);
  });

  it('いま来ている生き物に会うと、図鑑に残る。来ていない生き物には会えない', async () => {
    const viewer = await account('むしずき');
    const bed = await person('むしずき');
    // 生き物が来る日を、日付から探す（天気と来る生き物は、日付だけで決まる）。
    await bloomWild(viewer, bed, '2145-04', FIRST_COMMON);
    let met = 0;
    for (const n of ['03', '04', '05']) {
      const now = noon(`2145-04-${n}`);
      const view = await gardenView(getDb(), viewer.id, now, 'ja');
      expect(view.visitors.length).toBeLessThanOrEqual(3);
      for (const guest of view.visitors) {
        await meetVisitor(getDb(), viewer.id, guest.id, now, 'ja');
        expect((await meetVisitor(getDb(), viewer.id, guest.id, now, 'ja')).isNew).toBe(false);
        const after = await gardenView(getDb(), viewer.id, now, 'ja');
        expect(after.finds.some((find) => find.kind === 'visitor' && find.key === guest.id)).toBe(
          true,
        );
        met++;
      }
      // フクロウは秋と冬の夜だけ。
      await expect(meetVisitor(getDb(), viewer.id, 'owl', now, 'ja')).rejects.toMatchObject({
        code: 'visitor_gone',
      });
    }
    expect(met).toBeGreaterThan(0);
  });
});
