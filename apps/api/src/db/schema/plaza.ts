import type { AvatarConfig } from '@family-tree/plaza';
import {
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';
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

/**
 * 持っている服（rnakaa/family-tree#8）。最初から持っている服はここには入れない（starterItems）。
 * 同じ服は1着だけ持つ。
 */
export const plazaWardrobe = pgTable(
  'plaza_wardrobe',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    /** どうやって手に入れたか（gift: プレゼント、reward: ゲームの景品）。 */
    source: text('source').notNull(),
    createdAt: created(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.itemId] })],
);

/**
 * プレゼント。1人が贈れるのは日本時間で1日1回で、DBの一意制約で守る。
 * 中身は、相手が開けたときにクローゼットへ入る。
 */
export const plazaGifts = pgTable(
  'plaza_gifts',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    message: text('message').notNull().default(''),
    /** 贈った日（日本時間）。 */
    giftDay: date('gift_day', { mode: 'string' }).notNull(),
    createdAt: created(),
    openedAt: timestamp('opened_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('plaza_gifts_one_per_day').on(table.fromUserId, table.giftDay),
    index('plaza_gifts_inbox_idx').on(table.toUserId, table.openedAt),
  ],
);
