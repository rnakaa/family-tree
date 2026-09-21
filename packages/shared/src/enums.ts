import { z } from 'zod';
import {
  answerTypes,
  childRelations,
  contactKinds,
  factKinds,
  locales,
  questionTargets,
  roles,
  unionEndReasons,
  unionTypes,
  visibilities,
} from './enums-core.js';

export * from './enums-core.js';

export const roleSchema = z.enum(roles);
export const unionTypeSchema = z.enum(unionTypes);
export const unionEndReasonSchema = z.enum(unionEndReasons);
export const childRelationSchema = z.enum(childRelations);
export const visibilitySchema = z.enum(visibilities);
export const factKindSchema = z.enum(factKinds);
export const contactKindSchema = z.enum(contactKinds);
export const answerTypeSchema = z.enum(answerTypes);
export const questionTargetSchema = z.enum(questionTargets);
export const localeSchema = z.enum(locales);
