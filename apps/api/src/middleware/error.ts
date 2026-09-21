import type { ErrorHandler, MiddlewareHandler } from 'hono';
import { ZodError } from 'zod';
import { ApiError, fromZodError } from '../errors.js';
import { logger } from '../logger.js';
import type { AppVariables } from './context.js';

export const errorHandler: ErrorHandler<{ Variables: AppVariables }> = (error, c) => {
  if (error instanceof ZodError) {
    const api = fromZodError(error);
    return c.json(api.toResponse(), api.status);
  }
  if (error instanceof ApiError) {
    if (error.status >= 500) logger.error({ err: error }, error.message);
    return c.json(error.toResponse(), error.status);
  }
  logger.error({ err: error, path: c.req.path }, '想定外のエラー');
  return c.json(
    { error: { code: 'internal_error', message: 'サーバー側で問題が起きました' } },
    500,
  );
};

/** JSON1行のアクセスログ。 */
export const requestLogger: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const started = Date.now();
  const requestId = c.req.header('x-request-id') ?? crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('x-request-id', requestId);
  await next();
  const duration = Date.now() - started;
  const level = c.res.status >= 500 ? 'error' : c.res.status >= 400 ? 'warn' : 'info';
  logger[level](
    {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: duration,
      userId: c.get('user')?.id ?? null,
    },
    'request',
  );
};
