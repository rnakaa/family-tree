import type { Server } from 'node:http';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { closeDb } from './db/index.js';
import { env } from './env.js';
import { logger } from './logger.js';
import { attachRealtime, type RealtimeHandle } from './realtime/server.js';
import { stopQueue } from './services/queue.js';

const app = createApp();
const port = env().PORT;

const server = serve({ fetch: app.fetch, port }, (info) => {
  logger.info({ port: info.port }, 'APIサーバーを起動しました');
});

// 1台で動かすときは、ひろば（WebSocket）も同じサーバーで受ける。
// 台数を増やす本番では `REALTIME_MODE=separate` にして、専用の realtime サービスに任せる。
const realtime: RealtimeHandle | null =
  env().REALTIME_MODE === 'embedded' ? attachRealtime(server as Server) : null;

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, '終了処理を始めます');
  await realtime?.close();
  server.close();
  await stopQueue();
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
