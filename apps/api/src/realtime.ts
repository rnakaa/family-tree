import { createServer } from 'node:http';
import { closeDb } from './db/index.js';
import { env } from './env.js';
import { logger } from './logger.js';
import { attachRealtime } from './realtime/server.js';

/**
 * ひろば（WebSocket）だけを受け持つサーバー。
 * 全員が同じ広場にいる必要があるので、APIのように台数を増やさず1台で動かす。
 * APIと同じイメージで、起動コマンドだけ変えて動かす。
 */
const server = createServer((request, response) => {
  if (request.url === '/healthz') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"status":"ok"}');
    return;
  }
  response.writeHead(404);
  response.end();
});

const realtime = attachRealtime(server);

server.listen(env().PORT, () => {
  logger.info({ port: env().PORT }, 'ひろばのサーバーを起動しました');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, '終了処理を始めます');
  await realtime.close();
  server.close();
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
