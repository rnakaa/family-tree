import { type AvatarConfig, defaultAvatar, keepOwned, normalizeAvatar } from '@family-tree/plaza';
import { eq } from 'drizzle-orm';
import { type Database, schema } from '../db/index.js';
import { ownedItems } from './inventory.js';

/** 保存したアバター。まだなければ、その人らしい既定の顔を返す。 */
export async function loadAvatar(
  db: Database,
  userId: string,
): Promise<{ avatar: AvatarConfig; saved: boolean }> {
  const [row] = await db
    .select({ config: schema.plazaAvatars.config })
    .from(schema.plazaAvatars)
    .where(eq(schema.plazaAvatars.userId, userId))
    .limit(1);
  const fallback = defaultAvatar(userId);
  if (!row) return { avatar: fallback, saved: false };
  // 以前に保存した形やパーツの数が変わっても、範囲に収めて返す。
  return { avatar: normalizeAvatar(row.config, fallback), saved: true };
}

export async function saveAvatar(
  db: Database,
  userId: string,
  input: unknown,
): Promise<AvatarConfig> {
  const normalized = normalizeAvatar(input, defaultAvatar(userId));
  // 持っていない服は着られない。
  const avatar = {
    ...normalized,
    outfit: keepOwned(normalized.outfit, await ownedItems(db, userId)),
  };
  await db
    .insert(schema.plazaAvatars)
    .values({ userId, config: avatar })
    .onConflictDoUpdate({ target: schema.plazaAvatars.userId, set: { config: avatar } });
  return avatar;
}
