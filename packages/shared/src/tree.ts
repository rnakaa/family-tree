import { z } from 'zod';
import { childRelationSchema, unionEndReasonSchema, unionTypeSchema } from './enums.js';
import { nameVariantSchema } from './name.js';
import { uuidSchema } from './person.js';

/**
 * 家系図キャンバスが必要とする最小限のデータ（要件 10章 `GET /tree`）。
 * 詳細プロフィールは人物を開いたときに別途取得する。
 */
export const treePersonSchema = z.object({
  id: uuidSchema,
  family: z.string().nullish(),
  given: z.string().nullish(),
  familyKana: z.string().nullish(),
  givenKana: z.string().nullish(),
  familyRomaji: z.string().nullish(),
  givenRomaji: z.string().nullish(),
  calledBy: z.string().nullish(),
  variants: z.array(nameVariantSchema).default([]),
  gender: z.string().nullish(),
  birthYear: z.int().nullish(),
  deathYear: z.int().nullish(),
  isLiving: z.boolean(),
  /** 生年月日の並べ替えキー（YYYYMMDD）。不明なら null。 */
  birthSort: z.int().nullish(),
  birthOrder: z.int().nullish(),
  /** 署名付きサムネイルURL。数時間で失効する。 */
  avatarUrl: z.string().nullish(),
  blurhash: z.string().nullish(),
});
export type TreePerson = z.infer<typeof treePersonSchema>;

export const treeUnionChildSchema = z.object({
  personId: uuidSchema,
  relation: childRelationSchema,
  position: z.int(),
});
export type TreeUnionChild = z.infer<typeof treeUnionChildSchema>;

export const treeUnionSchema = z.object({
  id: uuidSchema,
  partnerAId: uuidSchema.nullish(),
  partnerBId: uuidSchema.nullish(),
  type: unionTypeSchema,
  endReason: unionEndReasonSchema.nullish(),
  startSort: z.int().nullish(),
  children: z.array(treeUnionChildSchema).default([]),
});
export type TreeUnion = z.infer<typeof treeUnionSchema>;

export const treePayloadSchema = z.object({
  /** ログイン中のユーザーに紐づく人物（「自分」ボタンの移動先）。 */
  selfPersonId: uuidSchema.nullish(),
  /** 一族の始祖として扱う既定の起点。 */
  rootPersonId: uuidSchema.nullish(),
  persons: z.array(treePersonSchema),
  unions: z.array(treeUnionSchema),
  generatedAt: z.iso.datetime(),
});
export type TreePayload = z.infer<typeof treePayloadSchema>;

/** 人物IDから、その人が子として属するUnionのIDを引く索引。 */
export function buildChildIndex(unions: readonly TreeUnion[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const union of unions) {
    for (const child of union.children) {
      const list = index.get(child.personId);
      if (list) list.push(union.id);
      else index.set(child.personId, [union.id]);
    }
  }
  return index;
}

/** 人物IDから、その人が配偶者として属するUnionのIDを引く索引。 */
export function buildPartnerIndex(unions: readonly TreeUnion[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const add = (personId: string | null | undefined, unionId: string) => {
    if (!personId) return;
    const list = index.get(personId);
    if (list) list.push(unionId);
    else index.set(personId, [unionId]);
  };
  for (const union of unions) {
    add(union.partnerAId, union.id);
    add(union.partnerBId, union.id);
  }
  return index;
}
