import { fishing, tankCapacity } from '@family-tree/plaza';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { quietly, recordStats } from './achievements.js';
import { publish } from './plaza-events.js';

/**
 * みんなの水槽（rnakaa/family-tree#37）。釣ってとっておいた魚を、ひろばの水槽の自分の区画に飾る。
 * 飾れるのは最初5匹で、お店の「水槽の拡張」1つで1匹ふえる（最大10匹）。飾った魚は、みんなに見える。
 */

export class AquariumError extends ApiError {}

const table = schema.plazaCatches;
const EXPANSION = 'aquarium-slot';

export interface DisplayedFish {
  slot: number;
  catchId: string;
  species: string;
  /** cm */
  length: number;
  /** g */
  weight: number;
  caughtAt: string;
}

export interface AquariumSection {
  userId: string;
  name: string;
  capacity: number;
  fish: DisplayedFish[];
}

export interface TankCandidate {
  catchId: string;
  species: string;
  length: number;
  weight: number;
  caughtAt: string;
}

export interface MyTank {
  capacity: number;
  displayed: DisplayedFish[];
  /** 飾れる魚（とっておいた自分の魚で、まだ飾っていないもの。大きい順）。 */
  candidates: TankCandidate[];
}

/** 人ごとの、持っている水槽の拡張の数。 */
async function expansionsOf(db: Executor, userIds: string[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: schema.plazaInventory.userId, quantity: schema.plazaInventory.quantity })
    .from(schema.plazaInventory)
    .where(
      and(
        inArray(schema.plazaInventory.userId, userIds),
        eq(schema.plazaInventory.itemId, EXPANSION),
      ),
    );
  return new Map(rows.map((row) => [row.userId, row.quantity]));
}

/** その人が飾れる数。 */
export async function capacityOf(db: Executor, userId: string): Promise<number> {
  return tankCapacity((await expansionsOf(db, [userId])).get(userId) ?? 0);
}

function displayedOf(row: {
  slot: number | null;
  catchId: string;
  species: string;
  length: number;
  weight: number;
  caughtAt: Date;
}): DisplayedFish {
  return {
    slot: row.slot ?? 0,
    catchId: row.catchId,
    species: row.species,
    length: row.length,
    weight: row.weight,
    caughtAt: row.caughtAt.toISOString(),
  };
}

/** みんなの水槽：魚を飾っている人の区画（名前・飾れる数・魚）。名前の順。 */
export async function aquarium(db: Database): Promise<AquariumSection[]> {
  const rows = await db
    .select({
      userId: table.userId,
      name: schema.user.name,
      slot: table.displaySlot,
      catchId: table.id,
      species: table.species,
      length: table.lengthCm,
      weight: table.weightG,
      caughtAt: table.caughtAt,
    })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.userId))
    .where(isNotNull(table.displaySlot))
    .orderBy(asc(schema.user.name), asc(table.displaySlot));
  const sections = new Map<string, AquariumSection>();
  for (const row of rows) {
    const section = sections.get(row.userId) ?? {
      userId: row.userId,
      name: row.name,
      capacity: 0,
      fish: [],
    };
    section.fish.push(displayedOf(row));
    sections.set(row.userId, section);
  }
  const expansions = await expansionsOf(db, [...sections.keys()]);
  for (const section of sections.values()) {
    section.capacity = tankCapacity(expansions.get(section.userId) ?? 0);
  }
  return [...sections.values()];
}

/** 自分の区画：飾れる数・飾っている魚・飾れる候補。 */
export async function myTank(db: Database, userId: string): Promise<MyTank> {
  const [capacity, displayed, candidates] = await Promise.all([
    capacityOf(db, userId),
    db
      .select({
        slot: table.displaySlot,
        catchId: table.id,
        species: table.species,
        length: table.lengthCm,
        weight: table.weightG,
        caughtAt: table.caughtAt,
      })
      .from(table)
      .where(and(eq(table.userId, userId), isNotNull(table.displaySlot)))
      .orderBy(asc(table.displaySlot)),
    db
      .select({
        catchId: table.id,
        species: table.species,
        length: table.lengthCm,
        weight: table.weightG,
        caughtAt: table.caughtAt,
      })
      .from(table)
      .where(and(eq(table.userId, userId), eq(table.kept, true), isNull(table.displaySlot)))
      .orderBy(desc(table.lengthCm), desc(table.caughtAt))
      .limit(100),
  ]);
  return {
    capacity,
    displayed: displayed.map(displayedOf),
    candidates: candidates.map((row) => ({
      catchId: row.catchId,
      species: row.species,
      length: row.length,
      weight: row.weight,
      caughtAt: row.caughtAt.toISOString(),
    })),
  };
}

/**
 * 区画に魚を飾る（null で外す）。飾れるのは、とっておいた自分の魚だけ。
 * ほかの区画に飾っていた魚なら、そこから移す。飾りかえると、ひろばのみんなの画面に届く。
 */
export async function displayFish(
  db: Database,
  userId: string,
  slot: number,
  catchId: string | null,
): Promise<MyTank> {
  const capacity = await capacityOf(db, userId);
  if (!Number.isInteger(slot) || slot < 0 || slot >= capacity) {
    throw new AquariumError(422, 'aquarium_slot', errorText.aquariumSlot);
  }
  await db.transaction(async (tx) => {
    if (catchId) {
      const [row] = await tx
        .select({ kept: table.kept, species: table.species })
        .from(table)
        .where(and(eq(table.id, catchId), eq(table.userId, userId)));
      const species = row ? fishing.fishSpeciesById(row.species) : undefined;
      if (row?.kept !== true || !species || fishing.kindOf(species) !== 'fish') {
        throw new AquariumError(409, 'aquarium_fish', errorText.aquariumFish);
      }
    }
    // その区画にいた魚を外してから、飾る（同じ魚がほかの区画にいれば、そこから移る）。
    await tx
      .update(table)
      .set({ displaySlot: null })
      .where(and(eq(table.userId, userId), eq(table.displaySlot, slot)));
    if (catchId) {
      await tx.update(table).set({ displaySlot: slot }).where(eq(table.id, catchId));
    }
  });
  // 実績（#29）：飾っている数（いちばん多いとき）。
  const [shown] = await db
    .select({ total: count() })
    .from(table)
    .where(and(eq(table.userId, userId), isNotNull(table.displaySlot)));
  await quietly(recordStats(db, userId, [{ key: 'aquarium', max: shown?.total ?? 0 }]));
  await publish({ kind: 'aquarium' });
  return myTank(db, userId);
}
