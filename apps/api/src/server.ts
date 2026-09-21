import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { closeDb } from './db/index.js';
import { env } from './env.js';
import { logger } from './logger.js';
import { stopQueue } from './services/queue.js';

const app = createApp();
const port = env().PORT;

const server = serve({ fetch: app.fetch, port }, (info) => {
  logger.info({ port: info.port }, 'APIサーバーを起動しました');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, '終了処理を始めます');
  server.close();
  await stopQueue();
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
