import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { subscribeChanges } from '../services/events.js';

export const eventRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/events',
  summary: '他の人の編集を知らせる（Server-Sent Events）',
  tags: ['events'],
});
eventRoutes.get('/events', (c) => {
  const user = currentUser(c);
  return streamSSE(c, async (stream) => {
    const queue: string[] = [];
    let notify: (() => void) | null = null;
    const unsubscribe = subscribeChanges((event) => {
      // 自分の編集は通知しない（画面はすでに新しい状態になっている）。
      if (event.actorUserId === user.id) return;
      queue.push(JSON.stringify(event));
      notify?.();
    });
    stream.onAbort(unsubscribe);

    await stream.writeSSE({
      event: 'ready',
      data: JSON.stringify({ at: new Date().toISOString() }),
    });
    try {
      while (!stream.closed) {
        const item = queue.shift();
        if (item) {
          await stream.writeSSE({ event: 'change', data: item });
          continue;
        }
        // 接続を保つためのハートビート。プロキシのタイムアウトを避ける。
        const waited = await Promise.race([
          new Promise<boolean>((resolve) => {
            notify = () => resolve(true);
          }),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 25_000)),
        ]);
        notify = null;
        if (!waited) await stream.writeSSE({ event: 'ping', data: '1' });
      }
    } finally {
      unsubscribe();
    }
  });
});
