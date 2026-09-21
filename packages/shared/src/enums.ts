import { z } from 'zod';

/** 権限。上位ほど強い（要件 5章「権限」）。 */
export const roles = ['owner', 'admin', 'editor', 'viewer'] as const;
export const roleSchema = z.enum(roles);
export type Role = z.infer<typeof roleSchema>;

const roleRank: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

/** `role` が `required` 以上の権限を持つか。 */
export function roleAtLeast(role: Role, required: Role): boolean {
  return roleRank[role] >= roleRank[required];
}

/** 夫婦（家族単位）の種別。 */
export const unionTypes = ['marriage', 'partnership', 'unknown'] as const;
export const unionTypeSchema = z.enum(unionTypes);
export type UnionType = z.infer<typeof unionTypeSchema>;

/** 夫婦関係の終わり方。 */
export const unionEndReasons = ['divorce', 'bereavement', 'separation'] as const;
export const unionEndReasonSchema = z.enum(unionEndReasons);
export type UnionEndReason = z.infer<typeof unionEndReasonSchema>;

/** 親子関係の種別（実子・養子・継子・里子）。 */
export const childRelations = ['biological', 'adopted', 'step', 'foster'] as const;
export const childRelationSchema = z.enum(childRelations);
export type ChildRelation = z.infer<typeof childRelationSchema>;

/** 項目ごとの公開範囲。 */
export const visibilities = ['family', 'editors', 'private'] as const;
export const visibilitySchema = z.enum(visibilities);
export type Visibility = z.infer<typeof visibilitySchema>;

/** 期間を持つプロフィール項目の種別。 */
export const factKinds = [
  'education',
  'occupation',
  'residence',
  'certification',
  'other',
] as const;
export const factKindSchema = z.enum(factKinds);
export type FactKind = z.infer<typeof factKindSchema>;

/** 連絡先・SNSの種別。 */
export const contactKinds = [
  'phone',
  'email',
  'address',
  'line',
  'instagram',
  'x',
  'facebook',
  'linkedin',
  'youtube',
  'website',
  'other',
] as const;
export const contactKindSchema = z.enum(contactKinds);
export type ContactKind = z.infer<typeof contactKindSchema>;

/** 質問の回答形式。 */
export const answerTypes = ['short', 'long', 'choice', 'photo'] as const;
export const answerTypeSchema = z.enum(answerTypes);
export type AnswerType = z.infer<typeof answerTypeSchema>;

/** 質問に答えるのは本人か家族か。 */
export const questionTargets = ['self', 'family', 'both'] as const;
export const questionTargetSchema = z.enum(questionTargets);
export type QuestionTarget = z.infer<typeof questionTargetSchema>;

/** 対応言語。翻訳ファイルを足すだけで増やせる（要件 6章）。 */
export const locales = ['ja', 'en'] as const;
export const localeSchema = z.enum(locales);
export type Locale = z.infer<typeof localeSchema>;
export const defaultLocale: Locale = 'ja';
