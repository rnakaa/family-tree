import type { AvatarConfig } from '@family-tree/plaza';
import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth.js';

const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * ひろばのアバター（rnakaa/family-tree#3）。パーツの番号だけを持つ。
 * アカウントを消したら一緒に消える。
 */
export const plazaAvatars = pgTable('plaza_avatars', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  config: jsonb('config').$type<AvatarConfig>().notNull(),
  createdAt: created(),
  updatedAt: updated(),
});
