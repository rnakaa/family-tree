import { z } from 'zod';
import { ambiguousDateSchema } from './date.js';
import {
  childRelationSchema,
  contactKindSchema,
  factKindSchema,
  unionEndReasonSchema,
  unionTypeSchema,
  visibilitySchema,
} from './enums.js';
import { uuidSchema } from './ids.js';
import { personNamesSchema } from './name.js';

export { type Id, uuidSchema } from './ids.js';

/** 性別は任意・自由記述可（要件 7章）。既知の値は表示や続柄計算に使う。 */
export const genderSchema = z.string().max(32);

/**
 * 言語ごとの地名（rnakaa/family-tree#16）。地名を検索したときに OpenStreetMap から受け取る。
 * 表示するときは、画面の言語の名前 → なければ name の順に使う。
 */
export const placeNamesSchema = z.object({
  ja: z.string().max(160).optional(),
  en: z.string().max(160).optional(),
  ru: z.string().max(160).optional(),
});
export type PlaceNames = z.infer<typeof placeNamesSchema>;

export const placeSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(160),
  names: placeNamesSchema.nullish(),
  address: z.string().max(240).nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
});
export type Place = z.infer<typeof placeSchema>;

export const placeInputSchema = placeSchema.omit({ id: true }).extend({
  id: uuidSchema.optional(),
});
export type PlaceInput = z.infer<typeof placeInputSchema>;

/** 人物の中核。家系図の描画に必要なのはここまで。 */
export const personCoreSchema = personNamesSchema.extend({
  gender: genderSchema.nullish(),
  birthDate: ambiguousDateSchema.nullish(),
  deathDate: ambiguousDateSchema.nullish(),
  isLiving: z.boolean().default(true),
  /** 生年月日が不明なきょうだいの並び順（要件 8章 ルール4）。 */
  birthOrder: z.int().min(0).max(9999).nullish(),
  /** 双子の順番用。`HH:MM`。 */
  birthTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullish(),
  avatarPhotoId: uuidSchema.nullish(),
  note: z.string().max(4000).nullish(),
});
export type PersonCore = z.infer<typeof personCoreSchema>;

export const personDetailExtrasSchema = z.object({
  bloodType: z.enum(['A', 'B', 'O', 'AB']).nullish(),
  heightCm: z.int().min(30).max(280).nullish(),
  handedness: z.enum(['right', 'left', 'both']).nullish(),
  birthPlaceId: uuidSchema.nullish(),
  deathPlaceId: uuidSchema.nullish(),
  /** 宗派・菩提寺。 */
  buddhistSect: z.string().max(120).nullish(),
  hobbies: z.array(z.string().max(60)).max(30).default([]),
  skills: z.array(z.string().max(60)).max(30).default([]),
  dialect: z.string().max(80).nullish(),
  languages: z.array(z.string().max(40)).max(20).default([]),
  /** 一族独自の自由項目。管理者が定義したキーの値。 */
  customFields: z.record(z.string().max(64), z.unknown()).default({}),
});

export const personSchema = personCoreSchema.extend(personDetailExtrasSchema.shape).extend({
  id: uuidSchema,
  version: z.int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullish(),
});
export type Person = z.infer<typeof personSchema>;

/** 新しい人物を既存の人物とつなげながら作るときの指定（要件 6章「親を追加」など）。 */
export const relationAnchorSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('parent'),
    personId: uuidSchema,
    relation: childRelationSchema.default('biological'),
  }),
  z.object({
    kind: z.literal('child'),
    personId: uuidSchema,
    /** どの相手との子か。null は「相手は書かない」。省略すると、登録済みの組に入れる。 */
    unionId: uuidSchema.nullish(),
    relation: childRelationSchema.default('biological'),
  }),
  z.object({
    kind: z.literal('spouse'),
    personId: uuidSchema,
    /** 片親だけで登録してある子の、もう1人の親としても入れるとき、その組のID。 */
    unionId: uuidSchema.optional(),
    unionType: unionTypeSchema.default('marriage'),
  }),
  z.object({
    kind: z.literal('sibling'),
    personId: uuidSchema,
    relation: childRelationSchema.default('biological'),
  }),
]);
export type RelationAnchor = z.infer<typeof relationAnchorSchema>;

export const createPersonSchema = personCoreSchema
  .partial()
  .extend(personDetailExtrasSchema.partial().shape)
  .extend({
    /** 名前だけで登録できる（要件 6章）。何か1つは名前が要る。 */
    anchor: relationAnchorSchema.optional(),
  })
  .refine(
    (p) =>
      [
        p.family,
        p.given,
        p.familyKana,
        p.givenKana,
        p.familyRomaji,
        p.givenRomaji,
        p.calledBy,
      ].some((v) => !!v),
    { message: '名前を1つ以上入力してください', path: ['given'] },
  );
export type CreatePersonInput = z.infer<typeof createPersonSchema>;

/** 家系図の中の自分を選ぶ。 */
export const chooseSelfSchema = z.object({ personId: uuidSchema });

/** 自分を家系図に足して、同時につなぐ。生きている人としてだけ足せる。 */
export const createSelfSchema = z
  .object({
    family: z.string().trim().max(80).optional(),
    given: z.string().trim().max(80).optional(),
    anchor: relationAnchorSchema.optional(),
    /** いまつながっている人物。サーバーの記録と違えば断る（2回押して、二重に足さないように）。 */
    replaces: uuidSchema.nullable(),
  })
  .refine((p) => !!p.family || !!p.given, {
    message: '名前を1つ以上入力してください',
    path: ['given'],
  });
export type CreateSelfInput = z.infer<typeof createSelfSchema>;

export const updatePersonSchema = personCoreSchema
  .partial()
  .extend(personDetailExtrasSchema.partial().shape)
  .extend({
    /** 楽観ロック（要件 10章）。不一致なら409。 */
    version: z.int().min(1),
  });
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

export const unionSchema = z.object({
  id: uuidSchema,
  partnerAId: uuidSchema.nullish(),
  partnerBId: uuidSchema.nullish(),
  type: unionTypeSchema,
  startDate: ambiguousDateSchema.nullish(),
  endDate: ambiguousDateSchema.nullish(),
  endReason: unionEndReasonSchema.nullish(),
  ceremonyPlaceId: uuidSchema.nullish(),
  version: z.int().min(1),
});
export type Union = z.infer<typeof unionSchema>;

export const createUnionSchema = z
  .object({
    partnerAId: uuidSchema.nullish(),
    partnerBId: uuidSchema.nullish(),
    type: unionTypeSchema.default('marriage'),
    startDate: ambiguousDateSchema.nullish(),
    endDate: ambiguousDateSchema.nullish(),
    endReason: unionEndReasonSchema.nullish(),
    ceremonyPlaceId: uuidSchema.nullish(),
  })
  .refine((u) => !!u.partnerAId || !!u.partnerBId, {
    message: '少なくとも一方の配偶者を指定してください',
    path: ['partnerAId'],
  })
  .refine((u) => !u.partnerAId || u.partnerAId !== u.partnerBId, {
    message: '同じ人物同士は夫婦にできません',
    path: ['partnerBId'],
  });
export type CreateUnionInput = z.infer<typeof createUnionSchema>;

export const updateUnionSchema = z.object({
  type: unionTypeSchema.optional(),
  startDate: ambiguousDateSchema.nullish(),
  endDate: ambiguousDateSchema.nullish(),
  endReason: unionEndReasonSchema.nullish(),
  ceremonyPlaceId: uuidSchema.nullish(),
  version: z.int().min(1),
});
export type UpdateUnionInput = z.infer<typeof updateUnionSchema>;

export const addChildSchema = z.object({
  childId: uuidSchema,
  relation: childRelationSchema.default('biological'),
  /** 明示的な並び順。省略時は生年月日 → 既存の最大+1。 */
  position: z.int().min(0).max(9999).optional(),
});
export type AddChildInput = z.infer<typeof addChildSchema>;

export const reorderChildrenSchema = z.object({
  childIds: z.array(uuidSchema).min(1).max(40),
});
export type ReorderChildrenInput = z.infer<typeof reorderChildrenSchema>;

export const personFactSchema = z.object({
  id: uuidSchema,
  kind: factKindSchema,
  title: z.string().min(1).max(160),
  detail: z.string().max(600).nullish(),
  placeId: uuidSchema.nullish(),
  from: ambiguousDateSchema.nullish(),
  to: ambiguousDateSchema.nullish(),
  position: z.int().min(0).default(0),
});
export type PersonFact = z.infer<typeof personFactSchema>;

export const personFactInputSchema = personFactSchema
  .omit({ id: true })
  .partial({ position: true });
export type PersonFactInput = z.infer<typeof personFactInputSchema>;

export const personFactPatchSchema = personFactInputSchema.partial();
export type PersonFactPatch = z.infer<typeof personFactPatchSchema>;

export const contactSchema = z.object({
  id: uuidSchema,
  kind: contactKindSchema,
  value: z.string().min(1).max(400),
  label: z.string().max(60).nullish(),
  visibility: visibilitySchema.default('family'),
});
export type Contact = z.infer<typeof contactSchema>;

export const contactInputSchema = contactSchema.omit({ id: true });
export type ContactInput = z.infer<typeof contactInputSchema>;

export const contactPatchSchema = contactInputSchema.partial();
export type ContactPatch = z.infer<typeof contactPatchSchema>;

export const burialSchema = z.object({
  id: uuidSchema,
  personId: uuidSchema,
  placeId: uuidSchema.nullish(),
  templeName: z.string().max(160).nullish(),
  section: z.string().max(80).nullish(),
  directions: z.string().max(1000).nullish(),
});
export type Burial = z.infer<typeof burialSchema>;

export const photoSchema = z.object({
  id: uuidSchema,
  storageKey: z.string().min(1).max(400),
  width: z.int().min(1),
  height: z.int().min(1),
  blurhash: z.string().max(64).nullish(),
  takenYear: z.int().min(1800).max(3000).nullish(),
  caption: z.string().max(400).nullish(),
  createdAt: z.iso.datetime(),
});
export type Photo = z.infer<typeof photoSchema>;

/**
 * 子をどの夫婦（か1人の親）の子にするか。図の上で線を引いてつなぎ替えるときに使う。
 */
export const setParentsSchema = z.object({
  /** いまの組。ここから離れる。null なら、親を新しく足す。 */
  from: uuidSchema.nullable(),
  to: z.union([
    /** 図にある夫婦へ。`version` は画面で見ていた版（変わっていたら断る）。 */
    z.object({ unionId: uuidSchema, version: z.int().min(1) }),
    /** 1人の親、または2人へ。その2人の記録がなければ作る。 */
    z.object({ parents: z.array(uuidSchema).min(1).max(2) }),
  ]),
  /** 親を新しく足すときの種類。移すときは、今の種類を保つ。 */
  relation: childRelationSchema.default('biological'),
});
export type SetParentsInput = z.infer<typeof setParentsSchema>;
