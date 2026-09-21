import type { ErrorResponse } from '@family-tree/shared';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  toResponse(): ErrorResponse {
    return { error: { code: this.code, message: this.message, issues: this.issues } };
  }
}

export const unauthorized = (message = 'ログインが必要です') =>
  new ApiError(401, 'unauthorized', message);
export const forbidden = (message = 'この操作の権限がありません') =>
  new ApiError(403, 'forbidden', message);
export const notFound = (message = '見つかりません') => new ApiError(404, 'not_found', message);
export const conflict = (message = '他の人が先に更新しました。読み込み直してください') =>
  new ApiError(409, 'version_conflict', message);
export const badRequest = (message: string, issues?: { path: string; message: string }[]) =>
  new ApiError(400, 'bad_request', message, issues);
export const tooManyRequests = (message: string) => new ApiError(429, 'too_many_requests', message);

export function fromZodError(error: ZodError): ApiError {
  return new ApiError(
    422,
    'validation_failed',
    '入力内容を確認してください',
    error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  );
}
