import { defaultLocale, type ErrorResponse, type Locale } from '@family-tree/shared';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodError } from 'zod';
import { errorText, type LocalizedText } from './i18n/errors.js';

/**
 * 画面に返すエラー。文は3つの言語で持ち、返すときに画面の言語を選ぶ（i18n/errors.ts）。
 * ログには日本語の文を残す。
 */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    readonly text: LocalizedText,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(text.ja);
    this.name = 'ApiError';
  }

  toResponse(locale: Locale = defaultLocale): ErrorResponse {
    const message = this.text[locale] ?? this.text.ja;
    return { error: { code: this.code, message, issues: this.issues } };
  }
}

export const unauthorized = (text: LocalizedText = errorText.unauthorized) =>
  new ApiError(401, 'unauthorized', text);
export const forbidden = (text: LocalizedText = errorText.forbidden) =>
  new ApiError(403, 'forbidden', text);
export const notFound = (text: LocalizedText = errorText.notFound) =>
  new ApiError(404, 'not_found', text);
export const conflict = (text: LocalizedText = errorText.conflict) =>
  new ApiError(409, 'version_conflict', text);
export const badRequest = (text: LocalizedText, issues?: { path: string; message: string }[]) =>
  new ApiError(400, 'bad_request', text, issues);
export const tooManyRequests = (text: LocalizedText) =>
  new ApiError(429, 'too_many_requests', text);

export function fromZodError(error: ZodError): ApiError {
  return new ApiError(
    422,
    'validation_failed',
    errorText.validation,
    error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  );
}
