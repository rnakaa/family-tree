import { integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth.js';

/**
 * 案内ツアーの進み具合（rnakaa/family-tree#18）。人ごと・ツアーごとに1行。
 * 別の端末で開いても続きから案内できるよう、サーバーに持つ。
 * version を上げると、同じツアーをもう一度（新しくなったところから）案内できる。
 */
export const userOnboarding = pgTable(
  'user_onboarding',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    tourId: text('tour_id').notNull(),
    version: integer('version').notNull().default(1),
    /** いまの手順（途中で閉じたとき、ここから続ける）。 */
    step: text('step'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.userId, table.tourId] })],
);
