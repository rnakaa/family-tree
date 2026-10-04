import {
  type BirthdayCandidate,
  birthdaysOn,
  canPlant,
  type FlowerId,
  FREE_FLOWER,
  flowerIds,
  type GardenBed,
  type GardenView,
  type Growth,
  giftDay,
  growthOf,
  isFlowerId,
  jstParts,
  seasonOf,
  seedItemOf,
} from '@family-tree/plaza';
import { displayName, type Locale } from '@family-tree/shared';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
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
}

async function bedRows(db: Executor, personIds?: string[]): Promise<BedRow[]> {
  return db
    .select({
      personId: beds.personId,
      flower: beds.flower,
      plantedAt: beds.plantedAt,
      plantedBy: beds.plantedBy,
      plantedByName: schema.user.name,
    })
    .from(beds)
    .leftJoin(schema.user, eq(schema.user.id, beds.plantedBy))
    .where(personIds ? inArray(beds.personId, personIds) : undefined);
}

/** 植えてから水をもらった日の数と、最後にもらった日（花壇ごと）。 */
async function wateringStats(
  db: Executor,
  personIds?: string[],
): Promise<Map<string, { days: number; last: string | null }>> {
  const rows = await db
    .select({
      personId: waterings.personId,
      days: sql<number>`count(distinct ${waterings.day})::int`,
      last: sql<string | null>`max(${waterings.day})::text`,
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
  return new Map(rows.map((row) => [row.personId, { days: row.days, last: row.last }]));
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

function growthFor(
  bed: BedRow,
  stats: { days: number; last: string | null } | undefined,
  today: string,
): Growth {
  return growthOf({
    flower: isFlowerId(bed.flower) ? bed.flower : FREE_FLOWER,
    wateredDays: stats?.days ?? 0,
    lastWatered: stats?.last ?? null,
    plantedOn: giftDay(bed.plantedAt),
    today,
  });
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

/** 花壇の並び：自分の花壇、それから年上の人から（生まれた日がわからない人は後ろ、名前の順）。 */
function order(people: PersonRow[], userId: string): PersonRow[] {
  return [...people].sort((a, b) => {
    const mine = Number(b.ownerId === userId) - Number(a.ownerId === userId);
    if (mine !== 0) return mine;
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
    stats: { days: number; last: string | null } | undefined;
    waterers: { id: string; name: string }[];
    today: string;
    birthday: boolean;
  },
): GardenBed {
  const { bed, userId } = input;
  return {
    personId: person.id,
    name: person.name,
    ownerId: person.ownerId,
    mine: person.ownerId === userId,
    birthday: input.birthday,
    plant: bed
      ? {
          flower: isFlowerId(bed.flower) ? bed.flower : FREE_FLOWER,
          plantedAt: bed.plantedAt.toISOString(),
          plantedBy:
            bed.plantedBy && bed.plantedByName
              ? { id: bed.plantedBy, name: bed.plantedByName }
              : null,
          growth: growthFor(bed, input.stats, input.today),
        }
      : null,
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

/** 庭のようす（花壇の並び・育ち方・今日の水やり・まける種）。 */
export async function gardenView(
  db: Database,
  userId: string,
  now: Date,
  locale: Locale,
): Promise<GardenView> {
  const today = giftDay(now);
  const people = await livingPersons(db, locale);
  const [rows, stats, waterers, seeds] = await Promise.all([
    bedRows(db),
    wateringStats(db),
    todaysWaterers(db, today),
    seedsOf(db, userId, now),
  ]);
  const bedOf = new Map(rows.map((row) => [row.personId, row]));
  const birthdays = birthdayIds(people, now);
  const { month, hour } = jstParts(now);
  return {
    today,
    season: seasonOf(month),
    evening: hour >= 17 || hour < 4,
    beds: order(people, userId).map((person) =>
      bedView(person, {
        userId,
        bed: bedOf.get(person.id),
        stats: stats.get(person.id),
        waterers: waterers.get(person.id) ?? [],
        today,
        birthday: birthdays.has(person.id),
      }),
    ),
    seeds,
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
  const [[bed], stats, waterers] = await Promise.all([
    bedRows(db, [person.id]),
    wateringStats(db, [person.id]),
    todaysWaterers(db, today, [person.id]),
  ]);
  return bedView(person, {
    userId,
    bed,
    stats: stats.get(person.id),
    waterers: waterers.get(person.id) ?? [],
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
): Promise<WaterResult> {
  const person = await personFor(db, personId, locale);
  const today = giftDay(now);
  const result = await db.transaction(async (tx) => {
    const [bed] = await tx.select().from(beds).where(eq(beds.personId, personId)).for('update');
    if (!bed) throw new GardenError(409, 'bed_empty', errorText.bedEmpty);
    const row: BedRow = { ...bed, plantedByName: null };
    const before = growthFor(row, (await wateringStats(tx, [personId])).get(personId), today);
    const [added] = await tx
      .insert(waterings)
      .values({ personId, userId: user.id, day: today, wateredAt: now })
      .onConflictDoNothing()
      .returning({ personId: waterings.personId });
    if (!added) throw new GardenError(409, 'already_watered', errorText.alreadyWatered);
    const after = growthFor(row, (await wateringStats(tx, [personId])).get(personId), today);
    return {
      flower: (isFlowerId(bed.flower) ? bed.flower : FREE_FLOWER) as FlowerId,
      plantedBy: bed.plantedBy,
      bloomed: before.stage !== 'bloom' && after.stage === 'bloom',
      woke: before.sleeping && !after.sleeping,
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
    if (result.plantedBy) {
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
    if (flower !== FREE_FLOWER) {
      const item = seedItemOf(flower);
      if (!item) throw new GardenError(422, 'unknown_flower', errorText.unknownFlower);
      await consumeItem(tx, userId, item.id, 1, now);
    }
    await tx
      .insert(beds)
      .values({ personId, flower, plantedBy: userId, plantedAt: now })
      .onConflictDoUpdate({
        target: beds.personId,
        set: { flower, plantedBy: userId, plantedAt: now },
      });
  });
  await quietly(recordStats(db, userId, [{ key: 'garden_plants', add: 1 }]));
  return oneBed(db, userId, person, now);
}
