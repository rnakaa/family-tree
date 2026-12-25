import { z } from 'zod';
import { answerTypeSchema, localeSchema, questionTargetSchema, roleSchema } from './enums.js';
import { uuidSchema } from './ids.js';
import { PASSPHRASE_MAX } from './passphrase.js';

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** zodの検証エラーの詳細。 */
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const sessionUserSchema = z.object({
  id: z.string(),
  email: z.email(),
  name: z.string().nullish(),
  role: roleSchema,
  personId: uuidSchema.nullish(),
  locale: localeSchema,
  /** 表示設定（要件 6章 共通）。 */
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  textSize: z.enum(['normal', 'large']).default('normal'),
  calendarPreference: z.enum(['gregorian', 'wareki']).default('gregorian'),
  /** 誕生日・命日のお知らせメール。 */
  notifyAnniversaries: z.boolean().default(false),
  /** ひろばのお知らせメール（トーナメントの開催決定など、#42）。 */
  notifyPlaza: z.boolean().default(true),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export const updateMeSchema = z.object({
  name: z.string().max(80).optional(),
  locale: localeSchema.optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  textSize: z.enum(['normal', 'large']).optional(),
  calendarPreference: z.enum(['gregorian', 'wareki']).optional(),
  notifyAnniversaries: z.boolean().optional(),
  notifyPlaza: z.boolean().optional(),
});
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const createInvitationSchema = z.object({
  email: z.email().optional(),
  /** 家族がすぐに書けるように、選ばなければ編集者。 */
  role: roleSchema.default('editor'),
  /** 家系図上の誰なのか。ログイン直後に自分の位置を出すために使う。 */
  personId: uuidSchema.optional(),
  locale: localeSchema.default('ja'),
  /** メールを送らずリンクだけ発行する（LINEなどで手渡す運用）。 */
  sendEmail: z.boolean().default(true),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const invitationSchema = z.object({
  id: uuidSchema,
  email: z.email().nullish(),
  role: roleSchema,
  personId: uuidSchema.nullish(),
  expiresAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullish(),
  invitedByUserId: z.string().nullish(),
  /** 発行直後のみ返す。DBにはハッシュしか持たない。 */
  url: z.string().optional(),
});
export type Invitation = z.infer<typeof invitationSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(16).max(200),
  email: z.email(),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(80),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

/** 合言葉の長さの上限は、打ち込みすぎ（貼り間違い）を止めるだけのもの。 */
export const passphraseInputSchema = z.object({
  passphrase: z.string().min(1).max(PASSPHRASE_MAX),
});

/** 合言葉での登録（/join）。 */
export const joinSchema = passphraseInputSchema.extend({
  email: z.email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(80),
});
export type JoinInput = z.infer<typeof joinSchema>;

export const searchResultSchema = z.object({
  personId: uuidSchema,
  display: z.string(),
  secondary: z.string().nullish(),
  avatarUrl: z.string().nullish(),
  score: z.number(),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

export const uploadUrlRequestSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic']),
  contentLength: z
    .int()
    .min(1)
    .max(25 * 1024 * 1024),
  personId: uuidSchema.optional(),
});
export type UploadUrlRequest = z.infer<typeof uploadUrlRequestSchema>;

export const uploadUrlResponseSchema = z.object({
  photoId: uuidSchema,
  uploadUrl: z.string(),
  storageKey: z.string(),
  expiresAt: z.iso.datetime(),
  /** PUT時に付ける必要のあるヘッダ。 */
  headers: z.record(z.string(), z.string()),
});
export type UploadUrlResponse = z.infer<typeof uploadUrlResponseSchema>;

export const questionSchema = z.object({
  id: uuidSchema,
  category: z.string(),
  text: z.record(localeSchema, z.string()),
  answerType: answerTypeSchema,
  target: questionTargetSchema,
  choices: z.array(z.string()).default([]),
  minAge: z.int().nullish(),
  enabled: z.boolean(),
  position: z.int(),
});
export type Question = z.infer<typeof questionSchema>;

export const answerSchema = z.object({
  id: uuidSchema,
  questionId: uuidSchema.nullish(),
  subjectPersonId: uuidSchema,
  authorUserId: z.string().nullish(),
  authorName: z.string().nullish(),
  body: z.string(),
  photoIds: z.array(uuidSchema).default([]),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Answer = z.infer<typeof answerSchema>;

export const createAnswerSchema = z.object({
  questionId: uuidSchema.nullish(),
  body: z.string().min(1).max(8000),
  photoIds: z.array(uuidSchema).max(10).default([]),
});
export type CreateAnswerInput = z.infer<typeof createAnswerSchema>;

export const auditEntrySchema = z.object({
  id: uuidSchema,
  userId: z.string().nullish(),
  userName: z.string().nullish(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  before: z.unknown().nullish(),
  after: z.unknown().nullish(),
  createdAt: z.iso.datetime(),
  revertedAt: z.iso.datetime().nullish(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(200).optional(),
});
export type Pagination = z.infer<typeof paginationSchema>;
