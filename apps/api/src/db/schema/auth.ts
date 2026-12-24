import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Better Auth の標準テーブル。列名はアダプタの既定（キャメルケース）に合わせる。
 * `role` などアプリ固有の列は additionalFields として足している。
 */
export const user = pgTable(
  'user',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('emailVerified').notNull().default(false),
    image: text('image'),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
    /** owner / admin / editor / viewer */
    role: text('role').notNull().default('viewer'),
    /** 家系図上の自分。招待時に紐づける。 */
    personId: uuid('personId'),
    locale: text('locale').notNull().default('ja'),
    theme: text('theme').notNull().default('system'),
    textSize: text('textSize').notNull().default('normal'),
    calendarPreference: text('calendarPreference').notNull().default('gregorian'),
    /** 誕生日・命日のお知らせメール。 */
    notifyAnniversaries: boolean('notifyAnniversaries').notNull().default(false),
    /** ひろばのお知らせメール（トーナメントの開催決定など、#42）。 */
    notifyPlaza: boolean('notifyPlaza').notNull().default(true),
    disabledAt: timestamp('disabledAt', { withTimezone: true }),
  },
  (table) => [index('user_person_idx').on(table.personId)],
);

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ipAddress'),
    userAgent: text('userAgent'),
    userId: text('userId')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('session_user_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('accountId').notNull(),
    providerId: text('providerId').notNull(),
    userId: text('userId')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('accessToken'),
    refreshToken: text('refreshToken'),
    idToken: text('idToken'),
    accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { withTimezone: true }),
    scope: text('scope'),
    /** Argon2id のハッシュ。 */
    password: text('password'),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('account_user_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

/** ログイン試行の記録。同じアカウントへの連続失敗に待ち時間を入れる（要件 5章）。 */
export const loginAttempt = pgTable(
  'login_attempt',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    ipAddress: text('ipAddress'),
    succeeded: boolean('succeeded').notNull(),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('login_attempt_email_idx').on(table.email, table.createdAt)],
);

/**
 * 家族の合言葉（/join）。1行だけ使い、行がなければ登録は受け付けない。
 * 設定（app_settings）は家族のだれでも読めるので、そこには置かない。
 */
export const joinPassphrase = pgTable('join_passphrase', {
  id: text('id').primaryKey().default('singleton'),
  /** 形をそろえてから Argon2id にしたもの。もとの言葉はどこにも残さない。 */
  hash: text('hash').notNull(),
  /** 変えるたびに新しくなる印。登録の途中で変わったら、その登録はなかったことにする。 */
  generation: text('generation').notNull(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text('updatedByUserId').references(() => user.id, { onDelete: 'set null' }),
});

/**
 * パスワード再設定の6桁コード。メールのリンクが開けない端末のために、
 * 同じメールに載せるコードから再設定トークンを引けるようにする（要件 5章）。
 */
export const resetCodes = pgTable(
  'reset_codes',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    codeHash: text('codeHash').notNull(),
    token: text('token').notNull(),
    expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
    usedAt: timestamp('usedAt', { withTimezone: true }),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('reset_codes_email_idx').on(table.email, table.createdAt)],
);

/**
 * Better Auth の試行回数制限（要件 5章）。DBに置くのでAPIを何台に増やしても効く。
 * フェーズ4でValkeyに移すときは storage を切り替えるだけでよい。
 */
export const rateLimit = pgTable('rateLimit', {
  id: text('id').primaryKey(),
  key: text('key'),
  count: integer('count'),
  lastRequest: bigint('lastRequest', { mode: 'number' }),
});
