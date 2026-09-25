import type {
  AmbiguousDate,
  ChildRelation,
  NameVariant,
  PlaceNames,
  UnionEndReason,
  UnionType,
  Visibility,
} from '@family-tree/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';

/** IDはすべてUUIDv7（時系列順・分散環境でも衝突しない、要件10章）。 */
const id = () => uuid('id').primaryKey().$defaultFn(uuidv7);
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** 論理削除。復元できるようにする。 */
const deleted = () => timestamp('deleted_at', { withTimezone: true });

export const places = pgTable('places', {
  id: id(),
  /** 登録したときの名前（検索した言語のもの）。 */
  name: text('name').notNull(),
  /** 言語ごとの名前（rnakaa/family-tree#16）。表示は画面の言語 → name の順。 */
  names: jsonb('names').$type<PlaceNames>(),
  address: text('address'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  createdAt: created(),
  updatedAt: updated(),
});

export const photos = pgTable(
  'photos',
  {
    id: id(),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull().default('image/jpeg'),
    width: integer('width').notNull().default(0),
    height: integer('height').notNull().default(0),
    byteSize: integer('byte_size').notNull().default(0),
    /** 読み込み中のぼかし表示用。 */
    blurhash: text('blurhash'),
    takenYear: integer('taken_year'),
    caption: text('caption'),
    /** アップロード直後は false。ワーカーがEXIF除去と寸法取得を終えたら true。 */
    processed: boolean('processed').notNull().default(false),
    uploadedByUserId: text('uploaded_by_user_id'),
    createdAt: created(),
    updatedAt: updated(),
    deletedAt: deleted(),
  },
  (table) => [index('photos_processed_idx').on(table.processed)],
);

export const persons = pgTable(
  'persons',
  {
    id: id(),
    familyName: text('family_name'),
    givenName: text('given_name'),
    familyKana: text('family_kana'),
    givenKana: text('given_kana'),
    familyRomaji: text('family_romaji'),
    givenRomaji: text('given_romaji'),
    formerFamilyNames: jsonb('former_family_names').$type<string[]>().notNull().default([]),
    aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
    calledBy: text('called_by'),
    posthumousName: text('posthumous_name'),
    nameVariants: jsonb('name_variants').$type<NameVariant[]>().notNull().default([]),

    gender: text('gender'),
    birthDate: jsonb('birth_date').$type<AmbiguousDate | null>(),
    /** 並べ替え用の推定日（YYYYMMDD）。曖昧な日付でも順序を決められる。 */
    birthSort: integer('birth_sort'),
    birthTime: text('birth_time'),
    deathDate: jsonb('death_date').$type<AmbiguousDate | null>(),
    deathSort: integer('death_sort'),
    isLiving: boolean('is_living').notNull().default(true),
    birthOrder: integer('birth_order'),

    avatarPhotoId: uuid('avatar_photo_id').references(() => photos.id, { onDelete: 'set null' }),
    birthPlaceId: uuid('birth_place_id').references(() => places.id, { onDelete: 'set null' }),
    deathPlaceId: uuid('death_place_id').references(() => places.id, { onDelete: 'set null' }),

    bloodType: text('blood_type'),
    heightCm: integer('height_cm'),
    handedness: text('handedness'),
    buddhistSect: text('buddhist_sect'),
    hobbies: jsonb('hobbies').$type<string[]>().notNull().default([]),
    skills: jsonb('skills').$type<string[]>().notNull().default([]),
    dialect: text('dialect'),
    languages: jsonb('languages').$type<string[]>().notNull().default([]),
    /** 一族独自の自由項目の値。 */
    customFields: jsonb('custom_fields').$type<Record<string, unknown>>().notNull().default({}),
    note: text('note'),

    /** あいまい検索用（ひらがな・ローマ字・旧姓をつないだ文字列）。 */
    searchText: text('search_text').notNull().default(''),

    /** 楽観ロック用。更新のたびに +1。 */
    version: integer('version').notNull().default(1),
    createdAt: created(),
    updatedAt: updated(),
    deletedAt: deleted(),
  },
  (table) => [
    index('persons_birth_sort_idx').on(table.birthSort),
    index('persons_deleted_idx').on(table.deletedAt),
    index('persons_search_idx').using('gin', sql`${table.searchText} gin_trgm_ops`),
  ],
);

export const unions = pgTable(
  'unions',
  {
    id: id(),
    partnerAId: uuid('partner_a_id').references(() => persons.id, { onDelete: 'cascade' }),
    partnerBId: uuid('partner_b_id').references(() => persons.id, { onDelete: 'cascade' }),
    type: text('type').$type<UnionType>().notNull().default('marriage'),
    startDate: jsonb('start_date').$type<AmbiguousDate | null>(),
    startSort: integer('start_sort'),
    endDate: jsonb('end_date').$type<AmbiguousDate | null>(),
    endSort: integer('end_sort'),
    endReason: text('end_reason').$type<UnionEndReason | null>(),
    ceremonyPlaceId: uuid('ceremony_place_id').references(() => places.id, {
      onDelete: 'set null',
    }),
    version: integer('version').notNull().default(1),
    createdAt: created(),
    updatedAt: updated(),
    deletedAt: deleted(),
  },
  (table) => [
    index('unions_partner_a_idx').on(table.partnerAId),
    index('unions_partner_b_idx').on(table.partnerBId),
  ],
);

export const unionChildren = pgTable(
  'union_children',
  {
    id: id(),
    unionId: uuid('union_id')
      .notNull()
      .references(() => unions.id, { onDelete: 'cascade' }),
    childId: uuid('child_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    relation: text('relation').$type<ChildRelation>().notNull().default('biological'),
    /** 生年月日が不明なきょうだいの並び順。 */
    position: integer('position').notNull().default(0),
    createdAt: created(),
  },
  (table) => [
    uniqueIndex('union_children_unique').on(table.unionId, table.childId),
    index('union_children_child_idx').on(table.childId),
  ],
);

export const personFacts = pgTable(
  'person_facts',
  {
    id: id(),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    /** education / occupation / residence / certification / other */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    detail: text('detail'),
    placeId: uuid('place_id').references(() => places.id, { onDelete: 'set null' }),
    fromDate: jsonb('from_date').$type<AmbiguousDate | null>(),
    fromSort: integer('from_sort'),
    toDate: jsonb('to_date').$type<AmbiguousDate | null>(),
    toSort: integer('to_sort'),
    position: integer('position').notNull().default(0),
    createdAt: created(),
    updatedAt: updated(),
  },
  (table) => [index('person_facts_person_idx').on(table.personId, table.kind)],
);

export const contacts = pgTable(
  'contacts',
  {
    id: id(),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    value: text('value').notNull(),
    label: text('label'),
    /** family / editors / private（要件 5章：項目ごとの公開範囲）。 */
    visibility: text('visibility').$type<Visibility>().notNull().default('family'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (table) => [index('contacts_person_idx').on(table.personId)],
);

export const burials = pgTable(
  'burials',
  {
    id: id(),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    placeId: uuid('place_id').references(() => places.id, { onDelete: 'set null' }),
    templeName: text('temple_name'),
    section: text('section'),
    directions: text('directions'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (table) => [unique('burials_person_unique').on(table.personId)],
);

export const photoPeople = pgTable(
  'photo_people',
  {
    id: id(),
    photoId: uuid('photo_id')
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    /** 顔の位置（0〜1の相対座標）。集合写真の切り出しに使う。 */
    faceX: doublePrecision('face_x'),
    faceY: doublePrecision('face_y'),
    faceW: doublePrecision('face_w'),
    faceH: doublePrecision('face_h'),
    createdAt: created(),
  },
  (table) => [uniqueIndex('photo_people_unique').on(table.photoId, table.personId)],
);

export const personPhotos = pgTable(
  'person_photos',
  {
    id: id(),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    photoId: uuid('photo_id')
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    createdAt: created(),
  },
  (table) => [uniqueIndex('person_photos_unique').on(table.personId, table.photoId)],
);
