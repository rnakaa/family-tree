import { z } from 'zod';
import { childRelationSchema, unionEndReasonSchema, unionTypeSchema } from './enums.js';
import { uuidSchema } from './ids.js';
import { nameVariantSchema } from './name.js';

export * from './tree-core.js';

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
  birthSort: z.int().nullish(),
  birthOrder: z.int().nullish(),
  avatarUrl: z.string().nullish(),
  blurhash: z.string().nullish(),
});

export const treeUnionChildSchema = z.object({
  personId: uuidSchema,
  relation: childRelationSchema,
  position: z.int(),
});

export const treeUnionSchema = z.object({
  id: uuidSchema,
  partnerAId: uuidSchema.nullish(),
  partnerBId: uuidSchema.nullish(),
  type: unionTypeSchema,
  endReason: unionEndReasonSchema.nullish(),
  startSort: z.int().nullish(),
  children: z.array(treeUnionChildSchema).default([]),
});

export const treePayloadSchema = z.object({
  selfPersonId: uuidSchema.nullish(),
  rootPersonId: uuidSchema.nullish(),
  persons: z.array(treePersonSchema),
  unions: z.array(treeUnionSchema),
  generatedAt: z.iso.datetime(),
});
