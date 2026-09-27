import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { grantItem, setLoadout } from '../src/services/inventory.js';
import { listPets, loadPet, namePet, PetError } from '../src/services/pets.js';

/** おとものペット（rnakaa/family-tree#44）を、本物の PostgreSQL で確かめる。 */

afterAll(async () => {
  await closeDb();
});

async function person(): Promise<string> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `pets-${randomUUID().slice(0, 8)}@example.com`;
  await auth.api.signUpEmail({
    body: { email, password: 'familytree-pets', name: 'ペット', locale: 'ja' },
  });
  const [row] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));
  return row!.id;
}

describe('おとものペット（#44）', () => {
  it('持っているペットに名前を付け、1匹を連れて歩ける', async () => {
    const userId = await person();
    expect(await listPets(getDb(), userId)).toEqual({ pets: [], walking: null });
    // 持っていないペットには、名前を付けられない。
    await expect(namePet(getDb(), userId, 'pet-cat', 'たま')).rejects.toThrow(PetError);
    await grantItem(getDb(), userId, 'pet-cat', 'purchase');
    await grantItem(getDb(), userId, 'pet-fox', 'reward');
    expect((await namePet(getDb(), userId, 'pet-cat', '  たま  ')).name).toBe('たま');
    // まだ連れて歩いていない。
    expect(await loadPet(getDb(), userId)).toBeNull();
    await setLoadout(getDb(), userId, 'pet', 'pet-cat');
    expect(await loadPet(getDb(), userId)).toEqual({
      item: 'pet-cat',
      species: 'cat',
      name: 'たま',
    });
    const list = await listPets(getDb(), userId);
    expect(list.walking).toBe('pet-cat');
    expect(list.pets.map((pet) => pet.itemId).sort()).toEqual(['pet-cat', 'pet-fox']);
    // 空の名前で、名前を消す。
    expect((await namePet(getDb(), userId, 'pet-cat', '   ')).name).toBeNull();
    expect((await loadPet(getDb(), userId))?.name).toBeNull();
    // ペットでない物は、ペットの場所に置けない。
    await grantItem(getDb(), userId, 'fireworks-set', 'purchase');
    await expect(setLoadout(getDb(), userId, 'pet', 'fireworks-set')).rejects.toThrow();
  });
});
