import type { AnswerType, Locale, QuestionTarget, Role } from '@family-tree/shared';
import { DEFAULT_FAMILY_NAME } from '@family-tree/shared';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';
import { persons, photos } from './genealogy.js';

const id = () => uuid('id').primaryKey().$defaultFn(uuidv7);
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** 質問マスター。コードに埋め込まず、管理者が増やせるようデータで持つ（要件 7章）。 */
export const questions = pgTable(
  'questions',
  {
    id: id(),
    category: text('category').notNull(),
    /** 言語ごとの訳。 */
    text: jsonb('text').$type<Partial<Record<Locale, string>>>().notNull(),
    answerType: text('answer_type').$type<AnswerType>().notNull().default('short'),
    target: text('target').$type<QuestionTarget>().notNull().default('self'),
    choices: jsonb('choices').$type<string[]>().notNull().default([]),
    /** これ未満の年齢には出さない（恋愛・仕事の質問など）。 */
    minAge: integer('min_age'),
    enabled: boolean('enabled').notNull().default(true),
    position: integer('position').notNull().default(0),
    createdAt: created(),
    updatedAt: updated(),
  },
  (table) => [index('questions_enabled_idx').on(table.enabled, table.position)],
);

/** 回答と思い出。質問なしの自由投稿もここに入る。 */
export const answers = pgTable(
  'answers',
  {
    id: id(),
    questionId: uuid('question_id').references(() => questions.id, { onDelete: 'set null' }),
    /** 誰についての回答か。 */
    subjectPersonId: uuid('subject_person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    authorUserId: text('author_user_id'),
    /** 表示用の投稿者名。ユーザーを消しても記録は残す。 */
    authorName: text('author_name'),
    body: text('body').notNull().default(''),
    photoIds: jsonb('photo_ids').$type<string[]>().notNull().default([]),
    createdAt: created(),
    updatedAt: updated(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('answers_subject_idx').on(table.subjectPersonId, table.createdAt),
    index('answers_question_idx').on(table.questionId),
  ],
);

/** 「おじいちゃんに聞いてみる」で特定の人に届ける質問。 */
export const questionRequests = pgTable(
  'question_requests',
  {
    id: id(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    subjectPersonId: uuid('subject_person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    requestedByUserId: text('requested_by_user_id'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    createdAt: created(),
  },
  (table) => [index('question_requests_subject_idx').on(table.subjectPersonId)],
);

/** 今日の質問として出した履歴。同じ質問を続けて出さないために使う。 */
export const questionServes = pgTable(
  'question_serves',
  {
    id: id(),
    userId: text('user_id').notNull(),
    questionId: uuid('question_id').notNull(),
    subjectPersonId: uuid('subject_person_id').notNull(),
    skipped: boolean('skipped').notNull().default(false),
    servedOn: text('served_on').notNull(),
    createdAt: created(),
  },
  (table) => [index('question_serves_user_idx').on(table.userId, table.servedOn)],
);

/** 一族独自の項目の定義（値は persons.custom_fields に入れる）。 */
export const customFieldDefs = pgTable('custom_field_defs', {
  id: id(),
  key: text('key').notNull().unique(),
  label: jsonb('label').$type<Partial<Record<Locale, string>>>().notNull(),
  fieldType: text('field_type').notNull().default('text'),
  choices: jsonb('choices').$type<string[]>().notNull().default([]),
  position: integer('position').notNull().default(0),
  createdAt: created(),
  updatedAt: updated(),
});

/** 招待。トークンは平文で保存せずハッシュだけ持つ（要件 10章）。 */
export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    email: text('email'),
    role: text('role').$type<Role>().notNull().default('viewer'),
    personId: uuid('person_id').references(() => persons.id, { onDelete: 'set null' }),
    locale: text('locale').$type<Locale>().notNull().default('ja'),
    invitedByUserId: text('invited_by_user_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedByUserId: text('accepted_by_user_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: created(),
  },
  (table) => [index('invitations_email_idx').on(table.email)],
);

/** 誰がいつ何を変えたか。差分を持ち、元に戻せるようにする（要件 5章・6章）。 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    userId: text('user_id'),
    userName: text('user_name'),
    /** create / update / delete / restore / revert */
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: created(),
    revertedAt: timestamp('reverted_at', { withTimezone: true }),
    revertedByUserId: text('reverted_by_user_id'),
  },
  (table) => [
    index('audit_log_entity_idx').on(table.entityType, table.entityId, table.createdAt),
    index('audit_log_created_idx').on(table.createdAt),
  ],
);

/** 一族ごとの設定（表示名、アクセント色、既定の起点など）。1行だけ使う。 */
export const appSettings = pgTable('app_settings', {
  id: text('id').primaryKey().default('singleton'),
  familyName: text('family_name').notNull().default(DEFAULT_FAMILY_NAME),
  accentColor: text('accent_color').notNull().default('#3F5B4A'),
  /** 家系図の既定の起点（始祖）。 */
  rootPersonId: uuid('root_person_id').references(() => persons.id, { onDelete: 'set null' }),
  defaultLocale: text('default_locale').$type<Locale>().notNull().default('ja'),
  lastBackupAt: timestamp('last_backup_at', { withTimezone: true }),
  lastBackupBytes: integer('last_backup_bytes'),
  updatedAt: updated(),
});

/** 写真の使われ方を消さずに残すための参照。 */
export const answerPhotos = pgTable('answer_photos', {
  id: id(),
  answerId: uuid('answer_id')
    .notNull()
    .references(() => answers.id, { onDelete: 'cascade' }),
  photoId: uuid('photo_id')
    .notNull()
    .references(() => photos.id, { onDelete: 'cascade' }),
  createdAt: created(),
});
