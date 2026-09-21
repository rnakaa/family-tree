import { z } from 'zod';
import { localeSchema } from './enums.js';

export * from './name-core.js';

export const nameVariantSchema = z.object({
  script: z.string().min(1).max(16),
  family: z.string().max(80).optional(),
  given: z.string().max(80).optional(),
  order: z.enum(['family-first', 'given-first']).optional(),
});

export const personNamesSchema = z.object({
  family: z.string().max(80).nullish(),
  given: z.string().max(80).nullish(),
  familyKana: z.string().max(80).nullish(),
  givenKana: z.string().max(80).nullish(),
  familyRomaji: z.string().max(80).nullish(),
  givenRomaji: z.string().max(80).nullish(),
  formerFamilyNames: z.array(z.string().max(80)).max(8).default([]),
  aliases: z.array(z.string().max(80)).max(16).default([]),
  calledBy: z.string().max(80).nullish(),
  posthumousName: z.string().max(120).nullish(),
  variants: z.array(nameVariantSchema).max(12).default([]),
});

export const localeNameSchema = z.record(localeSchema, z.string());
export type LocaleName = z.infer<typeof localeNameSchema>;
