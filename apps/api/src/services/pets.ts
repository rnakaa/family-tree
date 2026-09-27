import {
  catalogItem,
  isPet,
  type PetSpecies,
  type PlayerPet,
  petItems,
  sanitizePetName,
} from '@family-tree/plaza';
import { and, eq } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { loadout, ownedItems } from './inventory.js';

/**
 * おとものペット（rnakaa/family-tree#44）。持っているペットのうち1匹を連れて歩ける
 * （持ち物の場所 pet）。ペットごとに名前を付けられる。
 */

export class PetError extends ApiError {}

const names = schema.plazaPetNames;

export interface OwnedPet {
  itemId: string;
  species: PetSpecies;
  name: string | null;
}

/** 持っているペットと、その名前。連れて歩いているペット。 */
export async function listPets(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<{ pets: OwnedPet[]; walking: string | null }> {
  const [owned, rows, choice] = await Promise.all([
    ownedItems(db, userId, now),
    db.select().from(names).where(eq(names.userId, userId)),
    loadout(db, userId),
  ]);
  const named = new Map(rows.map((row) => [row.itemId, row.name]));
  const have = new Set(owned);
  const pets = petItems
    .filter((item) => have.has(item.id))
    .map((item) => ({
      itemId: item.id,
      species: item.pet.species,
      name: named.get(item.id) ?? null,
    }));
  const walking = choice.pet && have.has(choice.pet) ? choice.pet : null;
  return { pets, walking };
}

/** いま連れて歩いているペット（ひろばのみんなに見せる）。いなければ null。 */
export async function loadPet(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<PlayerPet | null> {
  const { pets, walking } = await listPets(db, userId, now);
  const pet = pets.find((entry) => entry.itemId === walking);
  return pet ? { item: pet.itemId, species: pet.species, name: pet.name } : null;
}

/** ペットに名前を付ける（空なら名前を消す）。持っているペットだけ。 */
export async function namePet(
  db: Database,
  userId: string,
  itemId: string,
  input: string,
): Promise<OwnedPet> {
  const item = catalogItem(itemId);
  if (!isPet(item) || !(await ownedItems(db, userId)).includes(itemId)) {
    throw new PetError(404, 'pet_not_owned', errorText.petNotOwned);
  }
  const name = sanitizePetName(input);
  if (name === null) {
    await db.delete(names).where(and(eq(names.userId, userId), eq(names.itemId, itemId)));
  } else {
    await db
      .insert(names)
      .values({ userId, itemId, name })
      .onConflictDoUpdate({
        target: [names.userId, names.itemId],
        set: { name, updatedAt: new Date() },
      });
  }
  return { itemId, species: item.pet.species, name };
}
