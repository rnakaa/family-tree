import type { AchievementTier, GiftDrop } from '@family-tree/plaza';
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
  | { kind: 'item-granted'; to: string; item: string }
  /** コインの残高が変わった（本人の画面の数を変える、#22）。 */
  | { kind: 'wallet'; to: string; balance: number; delta: number; reason: string }
  /** ひろば全体の効き目（景色・お天気）が変わった（#28）。 */
  | { kind: 'world' }
  /** 花火が打ち上げられた（#28）。 */
  | { kind: 'fireworks'; by: string }
  /** 実績をとった（本人の画面に知らせる、#29）。 */
  | { kind: 'achievement'; to: string; id: string; tier: AchievementTier; coins: number };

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
