import {
  type BirthdayCandidate,
  BOUQUET_DAYS,
  BOUQUET_MAX,
  BOUQUET_MIN,
  BOUQUETS_PER_DAY,
  type Bouquet,
  birthdaysOn,
  canCross,
  canPlant,
  crossVariety,
  type FlowerId,
  FREE_FLOWER,
  flowerIds,
  flowers,
  type GardenBed,
  type GardenFind,
  type GardenView,
  type Growth,
  gardenWeather,
  giftDay,
  growthOf,
  isFlowerId,
  isVisitorId,
  jstParts,
  legacyVariety,
  rollVariety,
  type Stem,
  seasonOf,
  seedItemOf,
  type Variety,
  varietyKey,
  varietyOf,
  visitorsNow,
} from '@family-tree/plaza';
import { displayName, type Locale } from '@family-tree/shared';
import { and, asc, desc, eq, gt, gte, inArray, isNull, sql } from 'drizzle-orm';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { quietly, recordStats } from './achievements.js';
import { consumeItem, inventory } from './inventory.js';
import { notify } from './notices.js';

/**
 * みんなの花壇（rnakaa/family-tree#45）。庭には、生きている家族（家系図の人）1人ずつの花壇がある。
 * 種はだれでもまけ（植わっていれば、持ち主と植えた人だけが植えかえられる）、水はだれでも
 * 1つの花壇に1日1回やれる。育ち方は、水をもらった日（日本時間）の数で決まる（packages/plaza の garden.ts）。
 */

export class GardenError extends ApiError {}

const beds = schema.plazaGardenBeds;
const waterings = schema.plazaGardenWaterings;
const persons = schema.persons;
const stems = schema.plazaGardenStems;
const bouquets = schema.plazaGardenBouquets;
const hybrids = schema.plazaGardenHybrids;
const finds = schema.plazaGardenFinds;

interface PersonRow {
  id: string;
  name: string;
  birthDate: { month?: number; day?: number } | null;
  birthSort: number | null;
  ownerId: string | null;
}

/** 花壇のある人（生きている・消されていない）。名前は画面の言語で。 */
async function livingPersons(db: Executor, locale: Locale, only?: string): Promise<PersonRow[]> {
  const rows = await db
    .select({
      id: persons.id,
      familyName: persons.familyName,
      givenName: persons.givenName,
      familyKana: persons.familyKana,
      givenKana: persons.givenKana,
      familyRomaji: persons.familyRomaji,
      givenRomaji: persons.givenRomaji,
      nameVariants: persons.nameVariants,
      birthDate: persons.birthDate,
      birthSort: persons.birthSort,
    })
    .from(persons)
    .where(
      and(
        isNull(persons.deletedAt),
        eq(persons.isLiving, true),
        isNull(persons.deathDate),
        only ? eq(persons.id, only) : undefined,
      ),
    );
  if (rows.length === 0) return [];
  // その人のアカウント（止められていない人だけ。知らせを送る相手）。
  const accounts = await db
    .select({ id: schema.user.id, personId: schema.user.personId })
    .from(schema.user)
    .where(
      and(
        inArray(
          schema.user.personId,
          rows.map((row) => row.id),
        ),
        isNull(schema.user.disabledAt),
      ),
    );
  const ownerOf = new Map<string, string>();
  for (const account of accounts) {
    if (account.personId && !ownerOf.has(account.personId)) {
      ownerOf.set(account.personId, account.id);
    }
  }
  return rows.map((row) => ({
    id: row.id,
    name:
      displayName(
        {
          family: row.familyName,
          given: row.givenName,
          familyKana: row.familyKana,
          givenKana: row.givenKana,
          familyRomaji: row.familyRomaji,
          givenRomaji: row.givenRomaji,
          formerFamilyNames: [],
          aliases: [],
          variants: row.nameVariants ?? [],
        },
        { locale },
      ) || '?',
    birthDate: row.birthDate,
    birthSort: row.birthSort,
    ownerId: ownerOf.get(row.id) ?? null,
  }));
}

interface BedRow {
  personId: string;
  flower: string;
  plantedAt: Date;
  plantedBy: string | null;
  plantedByName: string | null;
  variety: string | null;
  bloomedAt: Date | null;
  cutDays: number | null;
  hybrid: boolean;
}

/** 植えてからの水やり：もらった日の数・最後にもらった日・やった人の数。 */
interface WaterStats {
  days: number;
  last: string | null;
  helpers: number;
}

async function bedRows(db: Executor, personIds?: string[]): Promise<BedRow[]> {
  return db
    .select({
      personId: beds.personId,
      flower: beds.flower,
      plantedAt: beds.plantedAt,
      plantedBy: beds.plantedBy,
      plantedByName: schema.user.name,
      variety: beds.variety,
      bloomedAt: beds.bloomedAt,
      cutDays: beds.cutDays,
      hybrid: beds.hybrid,
    })
    .from(beds)
    .leftJoin(schema.user, eq(schema.user.id, beds.plantedBy))
    .where(personIds ? inArray(beds.personId, personIds) : undefined);
}

/** 植えてからの水やり（花壇ごと）。 */
async function wateringStats(db: Executor, personIds?: string[]): Promise<Map<string, WaterStats>> {
  const rows = await db
    .select({
      personId: waterings.personId,
      days: sql<number>`count(distinct ${waterings.day})::int`,
      last: sql<string | null>`max(${waterings.day})::text`,
      helpers: sql<number>`count(distinct ${waterings.userId})::int`,
    })
    .from(waterings)
    .innerJoin(beds, eq(beds.personId, waterings.personId))
    .where(
      and(
        gte(waterings.wateredAt, beds.plantedAt),
        personIds ? inArray(waterings.personId, personIds) : undefined,
      ),
    )
    .groupBy(waterings.personId);
  return new Map(
    rows.map((row) => [row.personId, { days: row.days, last: row.last, helpers: row.helpers }]),
  );
}

/** 今日、水をくれた人（花壇ごと、先にくれた順）。 */
async function todaysWaterers(
  db: Executor,
  today: string,
  personIds?: string[],
): Promise<Map<string, { id: string; name: string }[]>> {
  const rows = await db
    .select({ personId: waterings.personId, id: schema.user.id, name: schema.user.name })
    .from(waterings)
    .innerJoin(schema.user, eq(schema.user.id, waterings.userId))
    .where(
      and(eq(waterings.day, today), personIds ? inArray(waterings.personId, personIds) : undefined),
    )
    .orderBy(waterings.wateredAt);
  const byBed = new Map<string, { id: string; name: string }[]>();
  for (const row of rows) {
    const list = byBed.get(row.personId) ?? [];
    list.push({ id: row.id, name: row.name });
    byBed.set(row.personId, list);
  }
  return byBed;
}

const flowerOf = (value: string): FlowerId => (isFlowerId(value) ? value : FREE_FLOWER);

function growthFor(
  bed: Pick<BedRow, 'flower' | 'plantedAt' | 'cutDays'>,
  stats: WaterStats | undefined,
  today: string,
): Growth {
  return growthOf({
    flower: flowerOf(bed.flower),
    cutDays: bed.cutDays,
    wateredDays: stats?.days ?? 0,
    lastWatered: stats?.last ?? null,
    plantedOn: giftDay(bed.plantedAt),
    today,
  });
}

/** もう咲いたことのある花の色（まだなら null）。色の仕組みができる前に咲いた花にも、色を決める。 */
function shownVariety(bed: BedRow, growth: Growth): string | null {
  const flower = flowerOf(bed.flower);
  if (bed.bloomedAt || growth.stage === 'bloom' || bed.cutDays !== null) {
    return (
      varietyOf(flower, bed.variety)?.id ??
      legacyVariety(flower, `${bed.personId}:${bed.plantedAt.toISOString()}`).id
    );
  }
  return null;
}

/** 花束が飾られているのは、贈った日から BOUQUET_DAYS 日。 */
function bouquetsSince(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - BOUQUET_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** 花壇に飾ってある花束（花壇ごと、新しい順に3つまで）。 */
async function bouquetsOn(
  db: Executor,
  today: string,
  personIds?: string[],
): Promise<Map<string, Bouquet[]>> {
  const rows = await db
    .select({
      id: bouquets.id,
      personId: bouquets.personId,
      fromId: bouquets.fromUser,
      fromName: schema.user.name,
      stems: bouquets.stems,
      message: bouquets.message,
      day: bouquets.day,
    })
    .from(bouquets)
    .leftJoin(schema.user, eq(schema.user.id, bouquets.fromUser))
    .where(
      and(
        gt(bouquets.day, bouquetsSince(today)),
        // 開発用の日付で先の日に贈った花束が、今日の庭に出ないように。
        sql`${bouquets.day} <= ${today}`,
        personIds ? inArray(bouquets.personId, personIds) : undefined,
      ),
    )
    .orderBy(desc(bouquets.createdAt));
  const byBed = new Map<string, Bouquet[]>();
  for (const row of rows) {
    const list = byBed.get(row.personId) ?? [];
    if (list.length >= 3) continue;
    list.push({
      id: row.id,
      from: row.fromId && row.fromName ? { id: row.fromId, name: row.fromName } : null,
      stems: row.stems.filter((stem): stem is Stem => isFlowerId(stem.flower)),
      message: row.message,
      day: row.day,
    });
    byBed.set(row.personId, list);
  }
  return byBed;
}

function birthdayIds(people: PersonRow[], now: Date): Set<string> {
  const { year, month, day } = jstParts(now);
  const candidates: BirthdayCandidate[] = people.map((person) => ({
    personId: person.id,
    name: person.name,
    userId: person.ownerId,
    birthDate: person.birthDate,
    isLiving: true,
    deathDate: null,
  }));
  return new Set(birthdaysOn(candidates, { year, month, day }).map((entry) => entry.personId));
}

/** 咲いている（眠っていない）花壇。生き物が来る。 */
function bloomingOf(views: GardenBed[]): { personId: string; flower: FlowerId }[] {
  return views.flatMap(({ personId, plant }) =>
    plant && plant.growth.stage === 'bloom' && !plant.growth.sleeping
      ? [{ personId, flower: plant.flower }]
      : [],
  );
}

/**
 * 花壇の並び：自分の花壇、花や花束のある花壇、アカウントのある人、それから年上の人から
 * （生まれた日がわからない人は後ろ、名前の順）。空の花壇ばかりが続かないように。
 */
function order(people: PersonRow[], userId: string, lively: ReadonlySet<string>): PersonRow[] {
  const rank = (person: PersonRow) =>
    person.ownerId === userId ? 0 : lively.has(person.id) ? 1 : person.ownerId ? 2 : 3;
  return [...people].sort((a, b) => {
    const near = rank(a) - rank(b);
    if (near !== 0) return near;
    if (a.birthSort !== b.birthSort) {
      if (a.birthSort === null) return 1;
      if (b.birthSort === null) return -1;
      return a.birthSort - b.birthSort;
    }
    return a.name.localeCompare(b.name, 'ja');
  });
}

function bedView(
  person: PersonRow,
  input: {
    userId: string;
    bed: BedRow | undefined;
    stats: WaterStats | undefined;
    waterers: { id: string; name: string }[];
    bouquets: Bouquet[];
    today: string;
    birthday: boolean;
  },
): GardenBed {
  const { bed, userId } = input;
  const growth = bed ? growthFor(bed, input.stats, input.today) : null;
  return {
    personId: person.id,
    name: person.name,
    ownerId: person.ownerId,
    mine: person.ownerId === userId,
    birthday: input.birthday,
    plant:
      bed && growth
        ? {
            flower: flowerOf(bed.flower),
            plantedAt: bed.plantedAt.toISOString(),
            plantedBy:
              bed.plantedBy && bed.plantedByName
                ? { id: bed.plantedBy, name: bed.plantedByName }
                : null,
            growth,
            variety: shownVariety(bed, growth),
            hybrid: bed.hybrid,
            helpers: input.stats?.helpers ?? 0,
            canCut:
              growth.stage === 'bloom' &&
              !growth.sleeping &&
              canPlant(
                { planted: true, ownerId: person.ownerId, plantedBy: bed.plantedBy },
                userId,
              ),
          }
        : null,
    bouquets: input.bouquets,
    wateredToday: input.waterers,
    wateredByMe: input.waterers.some((entry) => entry.id === userId),
    canPlant: canPlant(
      { planted: !!bed, ownerId: person.ownerId, plantedBy: bed?.plantedBy ?? null },
      userId,
    ),
  };
}

/** まける種と、持っている数（最初の種は、いくらでも）。 */
async function seedsOf(db: Database, userId: string, now: Date): Promise<GardenView['seeds']> {
  const items = await inventory(db, userId, now);
  const counts = new Map(items.map((row) => [row.itemId, row.quantity]));
  return flowerIds.map((flower) => {
    if (flower === FREE_FLOWER) return { flower, itemId: null, count: null };
    const item = seedItemOf(flower);
    return { flower, itemId: item?.id ?? null, count: item ? (counts.get(item.id) ?? 0) : 0 };
  });
}

/** 自分のかご・かけ合わせた種・今日あと何束贈れるか。 */
async function basketOf(
  db: Executor,
  userId: string,
  today: string,
): Promise<Pick<GardenView, 'basket' | 'hybrids' | 'crossedToday' | 'bouquetsLeft'>> {
  const [stemRows, seedRows, [sent]] = await Promise.all([
    db
      .select({ flower: stems.flower, variety: stems.variety, count: stems.count })
      .from(stems)
      .where(and(eq(stems.userId, userId), gt(stems.count, 0))),
    db
      .select({ flower: hybrids.flower, day: hybrids.day, plantedAt: hybrids.plantedAt })
      .from(hybrids)
      .where(eq(hybrids.userId, userId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bouquets)
      .where(and(eq(bouquets.fromUser, userId), eq(bouquets.day, today))),
  ]);
  const seedCount = new Map<FlowerId, number>();
  for (const row of seedRows) {
    if (row.plantedAt || !isFlowerId(row.flower)) continue;
    seedCount.set(row.flower, (seedCount.get(row.flower) ?? 0) + 1);
  }
  return {
    basket: stemRows
      .flatMap((row) => (isFlowerId(row.flower) ? [{ ...row, flower: row.flower }] : []))
      .sort((a, b) => flowerIds.indexOf(a.flower) - flowerIds.indexOf(b.flower)),
    hybrids: [...seedCount].map(([flower, count]) => ({ flower, count })),
    crossedToday: seedRows.some((row) => row.day === today),
    bouquetsLeft: Math.max(0, BOUQUETS_PER_DAY - (sent?.count ?? 0)),
  };
}

/** 家族の花図鑑（見つけた順）。 */
async function findRows(db: Executor): Promise<GardenFind[]> {
  const rows = await db
    .select({
      kind: finds.kind,
      key: finds.key,
      byId: finds.foundBy,
      byName: schema.user.name,
      day: finds.day,
    })
    .from(finds)
    .leftJoin(schema.user, eq(schema.user.id, finds.foundBy))
    .orderBy(asc(finds.day));
  return rows.map((row) => ({
    kind: row.kind === 'visitor' ? 'visitor' : 'flower',
    key: row.key,
    by: row.byId && row.byName ? { id: row.byId, name: row.byName } : null,
    day: row.day,
  }));
}

/** 図鑑に書く。はじめてなら true（同時に見つけても、1人だけ）。 */
async function recordFind(
  db: Executor,
  kind: GardenFind['kind'],
  key: string,
  userId: string,
  day: string,
): Promise<boolean> {
  const added = await db
    .insert(finds)
    .values({ kind, key, foundBy: userId, day })
    .onConflictDoNothing()
    .returning({ key: finds.key });
  return added.length > 0;
}

/** その時刻の、庭の空もよう。 */
function skyOf(now: Date) {
  const day = giftDay(now);
  const { month, hour } = jstParts(now);
  const season = seasonOf(month);
  return {
    day,
    season,
    hour,
    evening: hour >= 17 || hour < 4,
    weather: gardenWeather(day, season),
  };
}

/** 庭のようす（花壇の並び・育ち方・今日の水やり・まける種）。 */
export async function gardenView(
  db: Database,
  userId: string,
  now: Date,
  locale: Locale,
): Promise<GardenView> {
  const today = giftDay(now);
  const people = await livingPersons(db, locale);
  const [rows, stats, waterers, seeds, vases, mine, found] = await Promise.all([
    bedRows(db),
    wateringStats(db),
    todaysWaterers(db, today),
    seedsOf(db, userId, now),
    bouquetsOn(db, today),
    basketOf(db, userId, today),
    findRows(db),
  ]);
  const bedOf = new Map(rows.map((row) => [row.personId, row]));
  const birthdays = birthdayIds(people, now);
  const sky = skyOf(now);
  const views = order(people, userId, new Set([...bedOf.keys(), ...vases.keys()])).map((person) =>
    bedView(person, {
      userId,
      bed: bedOf.get(person.id),
      stats: stats.get(person.id),
      waterers: waterers.get(person.id) ?? [],
      bouquets: vases.get(person.id) ?? [],
      today,
      birthday: birthdays.has(person.id),
    }),
  );
  return {
    today,
    season: sky.season,
    evening: sky.evening,
    hour: sky.hour,
    weather: sky.weather,
    beds: views,
    seeds,
    ...mine,
    visitors: visitorsNow({ ...sky, blooming: bloomingOf(views) }),
    finds: found,
  };
}

/** 花壇1つ（水やり・種まきのあとに返す）。 */
async function oneBed(
  db: Executor,
  userId: string,
  person: PersonRow,
  now: Date,
): Promise<GardenBed> {
  const today = giftDay(now);
  const [[bed], stats, waterers, vases] = await Promise.all([
    bedRows(db, [person.id]),
    wateringStats(db, [person.id]),
    todaysWaterers(db, today, [person.id]),
    bouquetsOn(db, today, [person.id]),
  ]);
  return bedView(person, {
    userId,
    bed,
    stats: stats.get(person.id),
    waterers: waterers.get(person.id) ?? [],
    bouquets: vases.get(person.id) ?? [],
    today,
    birthday: birthdayIds([person], now).has(person.id),
  });
}

async function personFor(db: Executor, personId: string, locale: Locale): Promise<PersonRow> {
  const [person] = await livingPersons(db, locale, personId);
  if (!person) throw new GardenError(404, 'bed_not_found', errorText.bedNotFound);
  return person;
}

export interface WaterResult {
  bed: GardenBed;
  /** この水で咲いた。 */
  bloomed: boolean;
  /** 眠っていたのが起きた。 */
  woke: boolean;
  /** はじめて咲いて、色がわかった（図鑑にはじめて載ったら isNew）。 */
  reveal: { flower: FlowerId; variety: string; isNew: boolean } | null;
}

/**
 * 水をやる（1つの花壇に、1人1日1回）。花壇の持ち主に知らせ、咲いたら、持ち主と植えた人に知らせる。
 * 同じ花壇への水やりは、花壇の行を押さえて順番にする（咲いた知らせを一度だけにする）。
 */
export async function waterBed(
  db: Database,
  user: { id: string; name: string },
  personId: string,
  now: Date,
  locale: Locale,
  random: () => number = Math.random,
): Promise<WaterResult> {
  const person = await personFor(db, personId, locale);
  const today = giftDay(now);
  const result = await db.transaction(async (tx) => {
    const [bed] = await tx.select().from(beds).where(eq(beds.personId, personId)).for('update');
    if (!bed) throw new GardenError(409, 'bed_empty', errorText.bedEmpty);
    const before = growthFor(bed, (await wateringStats(tx, [personId])).get(personId), today);
    const [added] = await tx
      .insert(waterings)
      .values({ personId, userId: user.id, day: today, wateredAt: now })
      .onConflictDoNothing()
      .returning({ personId: waterings.personId });
    if (!added) throw new GardenError(409, 'already_watered', errorText.alreadyWatered);
    const stats = (await wateringStats(tx, [personId])).get(personId);
    const after = growthFor(bed, stats, today);
    const flower = flowerOf(bed.flower);
    // はじめて咲いた日に、色が決まる（かけ合わせた種は、まいたときに決まっている）。
    let reveal: WaterResult['reveal'] = null;
    if (after.stage === 'bloom' && !bed.bloomedAt) {
      const known =
        varietyOf(flower, bed.variety) ??
        (before.stage === 'bloom' || bed.cutDays !== null
          ? legacyVariety(flower, `${personId}:${bed.plantedAt.toISOString()}`)
          : rollVariety(flower, stats?.helpers ?? 1, random));
      await tx
        .update(beds)
        .set({ variety: known.id, bloomedAt: now })
        .where(eq(beds.personId, personId));
      const isNew = await recordFind(tx, 'flower', varietyKey(flower, known.id), user.id, today);
      reveal = { flower, variety: known.id, isNew };
    }
    return {
      flower,
      plantedBy: bed.plantedBy,
      bloomed: before.stage !== 'bloom' && after.stage === 'bloom',
      // 摘んだあとに、また咲いただけのときは、実績に数えない。
      firstBloom: before.stage !== 'bloom' && after.stage === 'bloom' && bed.cutDays === null,
      woke: before.sleeping && !after.sleeping,
      reveal,
    };
  });

  const by = { id: user.id, name: user.name };
  const about = { id: person.id, name: person.name };
  if (person.ownerId && person.ownerId !== user.id) {
    await quietly(
      notify(
        db,
        person.ownerId,
        'garden',
        { event: 'watered', by, person: about, flower: result.flower, own: true },
        now,
      ),
    );
  }
  if (result.bloomed) {
    const told = new Set([user.id]);
    for (const to of [person.ownerId, result.plantedBy]) {
      if (!to || told.has(to)) continue;
      told.add(to);
      await quietly(
        notify(
          db,
          to,
          'garden',
          {
            event: 'bloomed',
            by,
            person: about,
            flower: result.flower,
            own: to === person.ownerId,
          },
          now,
        ),
      );
    }
    if (result.plantedBy && result.firstBloom) {
      await quietly(recordStats(db, result.plantedBy, [{ key: 'garden_blooms', add: 1 }]));
    }
  }
  await quietly(
    recordStats(db, user.id, [
      { key: 'garden_waters', add: 1 },
      { key: 'garden_beds', member: personId },
    ]),
  );
  return {
    bed: await oneBed(db, user.id, person, now),
    bloomed: result.bloomed,
    woke: result.woke,
    reveal: result.reveal,
  };
}

/**
 * 種をまく。空いている花壇にはだれでも、植わっていれば持ち主と植えた人だけ（植えかえ）。
 * 最初の種（野の花）はいくらでもまけ、お店の種は1つ使う。
 */
export async function plantSeed(
  db: Database,
  userId: string,
  personId: string,
  flower: string,
  now: Date,
  locale: Locale,
  /** お店の種ではなく、自分がかけ合わせた種をまく。 */
  hybrid = false,
): Promise<GardenBed> {
  if (!isFlowerId(flower)) throw new GardenError(422, 'unknown_flower', errorText.unknownFlower);
  const person = await personFor(db, personId, locale);
  await db.transaction(async (tx) => {
    const [bed] = await tx.select().from(beds).where(eq(beds.personId, personId)).for('update');
    const allowed = canPlant(
      { planted: !!bed, ownerId: person.ownerId, plantedBy: bed?.plantedBy ?? null },
      userId,
    );
    if (!allowed) throw new GardenError(403, 'bed_taken', errorText.bedTaken);
    let variety: string | null = null;
    if (hybrid) {
      const [seed] = await tx
        .select()
        .from(hybrids)
        .where(
          and(eq(hybrids.userId, userId), eq(hybrids.flower, flower), isNull(hybrids.plantedAt)),
        )
        .orderBy(asc(hybrids.day))
        .limit(1)
        .for('update');
      if (!seed) throw new GardenError(409, 'no_hybrid_seed', errorText.noHybridSeed);
      await tx
        .update(hybrids)
        .set({ plantedAt: now })
        .where(and(eq(hybrids.userId, userId), eq(hybrids.day, seed.day)));
      variety = seed.variety;
    } else if (flower !== FREE_FLOWER) {
      const item = seedItemOf(flower);
      if (!item) throw new GardenError(422, 'unknown_flower', errorText.unknownFlower);
      await consumeItem(tx, userId, item.id, 1, now);
    }
    const values = {
      flower,
      plantedBy: userId,
      plantedAt: now,
      variety,
      hybrid,
      bloomedAt: null,
      cutDays: null,
    };
    await tx
      .insert(beds)
      .values({ personId, ...values })
      .onConflictDoUpdate({ target: beds.personId, set: values });
  });
  await quietly(recordStats(db, userId, [{ key: 'garden_plants', add: 1 }]));
  return oneBed(db, userId, person, now);
}

/** その花壇の行を押さえて、いまのようすを読む（植わっていなければ null）。 */
async function lockBed(tx: Executor, personId: string, today: string) {
  const [bed] = await tx.select().from(beds).where(eq(beds.personId, personId)).for('update');
  if (!bed) return null;
  const stats = (await wateringStats(tx, [personId])).get(personId);
  const growth = growthFor(bed, stats, today);
  const row: BedRow = { ...bed, plantedByName: null };
  return {
    row,
    flower: flowerOf(bed.flower),
    days: stats?.days ?? 0,
    blooming: growth.stage === 'bloom' && !growth.sleeping,
    variety: shownVariety(row, growth),
  };
}

export interface CutResult {
  bed: GardenBed;
  stem: Stem;
  count: number;
}

/** 咲いている花を摘んで、自分のかごに入れる。株は残り、つぼみに戻る。 */
export async function cutBed(
  db: Database,
  userId: string,
  personId: string,
  now: Date,
  locale: Locale,
): Promise<CutResult> {
  const person = await personFor(db, personId, locale);
  const today = giftDay(now);
  const cut = await db.transaction(async (tx) => {
    const bed = await lockBed(tx, personId, today);
    if (!bed) throw new GardenError(409, 'not_blooming', errorText.notBlooming);
    const allowed = canPlant(
      { planted: true, ownerId: person.ownerId, plantedBy: bed.row.plantedBy },
      userId,
    );
    if (!allowed) throw new GardenError(403, 'cut_not_allowed', errorText.cutNotAllowed);
    if (!bed.blooming || !bed.variety) {
      throw new GardenError(409, 'not_blooming', errorText.notBlooming);
    }
    const stem: Stem = { flower: bed.flower, variety: bed.variety };
    const count = flowers[bed.flower].stems;
    await tx
      .update(beds)
      .set({
        cutDays: bed.days,
        variety: stem.variety,
        bloomedAt: bed.row.bloomedAt ?? now,
      })
      .where(eq(beds.personId, personId));
    await tx
      .insert(stems)
      .values({ userId, ...stem, count })
      .onConflictDoUpdate({
        target: [stems.userId, stems.flower, stems.variety],
        set: { count: sql`${stems.count} + ${count}` },
      });
    await recordFind(tx, 'flower', varietyKey(stem.flower, stem.variety), userId, today);
    return { stem, count };
  });
  return { bed: await oneBed(db, userId, person, now), ...cut };
}

/**
 * 咲いている2つの花壇（同じ花の色ちがい）をかけ合わせ、種を1つもらう（1人1日1回）。
 * 花は減らない。何色が咲くかは、咲くまで教えない。
 */
export async function crossBeds(
  db: Database,
  userId: string,
  personId: string,
  withId: string,
  now: Date,
  locale: Locale,
  random: () => number = Math.random,
): Promise<{ flower: FlowerId }> {
  await Promise.all([personFor(db, personId, locale), personFor(db, withId, locale)]);
  const today = giftDay(now);
  return db.transaction(async (tx) => {
    const mismatch = () => new GardenError(409, 'cross_mismatch', errorText.crossMismatch);
    if (personId === withId) throw mismatch();
    // いつも同じ順に押さえる（2人が逆の順にかけ合わせても、待ち合わない）。
    const [a, b] = [
      await lockBed(tx, personId < withId ? personId : withId, today),
      await lockBed(tx, personId < withId ? withId : personId, today),
    ];
    if (!a?.blooming || !b?.blooming || !a.variety || !b.variety) throw mismatch();
    if (
      !canCross({ flower: a.flower, variety: a.variety }, { flower: b.flower, variety: b.variety })
    ) {
      throw mismatch();
    }
    const child: Variety = crossVariety(a.flower, [a.variety, b.variety], random);
    const [added] = await tx
      .insert(hybrids)
      .values({ userId, day: today, flower: a.flower, variety: child.id })
      .onConflictDoNothing()
      .returning({ day: hybrids.day });
    if (!added) throw new GardenError(409, 'crossed_today', errorText.crossedToday);
    return { flower: a.flower };
  });
}

/** かごの花で花束をつくり、家族の花壇に飾る（1人1日3つまで）。その人にアカウントがあれば知らせる。 */
export async function giveBouquet(
  db: Database,
  user: { id: string; name: string },
  personId: string,
  input: { stems: Stem[]; message: string },
  now: Date,
  locale: Locale,
): Promise<GardenBed> {
  const person = await personFor(db, personId, locale);
  if (person.ownerId === user.id) {
    throw new GardenError(409, 'bouquet_self', errorText.bouquetSelf);
  }
  if (input.stems.length < BOUQUET_MIN || input.stems.length > BOUQUET_MAX) {
    throw new GardenError(422, 'bouquet_size', errorText.bouquetSize);
  }
  const today = giftDay(now);
  const needs = new Map<string, Stem & { count: number }>();
  for (const stem of input.stems) {
    if (!varietyOf(stem.flower, stem.variety)) {
      throw new GardenError(422, 'unknown_flower', errorText.unknownFlower);
    }
    const key = varietyKey(stem.flower, stem.variety);
    needs.set(key, { ...stem, count: (needs.get(key)?.count ?? 0) + 1 });
  }
  await db.transaction(async (tx) => {
    // 同じ人が同時に贈っても、1日の数をこえないように、順番にする。
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`garden-bouquet:${user.id}`}))`);
    const [sent] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(bouquets)
      .where(and(eq(bouquets.fromUser, user.id), eq(bouquets.day, today)));
    if ((sent?.count ?? 0) >= BOUQUETS_PER_DAY) {
      throw new GardenError(409, 'bouquet_limit', errorText.bouquetLimit);
    }
    for (const need of needs.values()) {
      const [left] = await tx
        .update(stems)
        .set({ count: sql`${stems.count} - ${need.count}` })
        .where(
          and(
            eq(stems.userId, user.id),
            eq(stems.flower, need.flower),
            eq(stems.variety, need.variety),
            gte(stems.count, need.count),
          ),
        )
        .returning({ count: stems.count });
      if (!left) throw new GardenError(409, 'bouquet_stems', errorText.bouquetStems);
    }
    await tx.insert(bouquets).values({
      personId,
      fromUser: user.id,
      stems: input.stems,
      message: input.message.trim(),
      day: today,
      createdAt: now,
    });
  });
  if (person.ownerId) {
    await quietly(
      notify(
        db,
        person.ownerId,
        'garden',
        {
          event: 'bouquet',
          by: { id: user.id, name: user.name },
          person: { id: person.id, name: person.name },
          flower: input.stems[0]!.flower,
          own: true,
        },
        now,
      ),
    );
  }
  return oneBed(db, user.id, person, now);
}

/** いま来ている生き物に会ったことを、図鑑に書く。はじめてなら isNew。 */
export async function meetVisitor(
  db: Database,
  userId: string,
  id: string,
  now: Date,
  locale: Locale,
): Promise<{ isNew: boolean }> {
  const view = await gardenView(db, userId, now, locale);
  if (!isVisitorId(id) || !view.visitors.some((visitor) => visitor.id === id)) {
    throw new GardenError(409, 'visitor_gone', errorText.visitorGone);
  }
  return { isNew: await recordFind(db, 'visitor', id, userId, view.today) };
}
