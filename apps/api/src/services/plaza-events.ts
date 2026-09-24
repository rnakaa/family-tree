import type { GiftDrop } from '@family-tree/plaza';
import { getClient } from '../db/index.js';
import { logger } from '../logger.js';

/**
 * API（HTTP）から、ひろばの WebSocket（realtime）へ知らせる。
 * 2つが別のプロセスで動いていても届くよう、Postgres の LISTEN / NOTIFY を使う。
 */
export const PLAZA_CHANNEL = 'plaza_events';

export type PlazaEvent =
  | { kind: 'gift-sent'; gift: GiftDrop }
  | { kind: 'gift-opened'; id: string; to: string; item: string }
  | { kind: 'item-granted'; to: string; item: string };

export async function publish(event: PlazaEvent): Promise<void> {
  try {
    await getClient().notify(PLAZA_CHANNEL, JSON.stringify(event));
  } catch (error) {
    // 知らせられなくても、記録は残っている（次に広場へ来たときに受け取れる）。
    logger.warn({ err: error }, 'plaza event publish failed');
  }
}

export async function subscribe(
  onEvent: (event: PlazaEvent) => void,
): Promise<() => Promise<void>> {
  const { unlisten } = await getClient().listen(PLAZA_CHANNEL, (payload) => {
    try {
      onEvent(JSON.parse(payload) as PlazaEvent);
    } catch (error) {
      logger.warn({ err: error }, 'plaza event ignored');
    }
  });
  return unlisten;
}
