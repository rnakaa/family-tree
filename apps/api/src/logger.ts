import { pino } from 'pino';
import { env } from './env.js';

/** ログはJSONで標準出力へ（要件 11章）。 */
export const logger = pino({
  level: env().LOG_LEVEL,
  base: { service: 'family-tree' },
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      '*.password',
      '*.token',
      '*.tokenHash',
    ],
    censor: '[redacted]',
  },
});

export type Logger = typeof logger;
