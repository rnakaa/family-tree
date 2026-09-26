import { fishing } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';

/**
 * 釣り場（rnakaa/family-tree#33・#34）。どの魚がいつ食いつくか、釣れたかどうかは、ここ（サーバー）で決める。
 * 釣れたら記録係（catches）に渡し、初めての種類かどうか・家族の記録・宝箱の中身を画面に届ける。
 */
export function createFishing(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  // 今日まだ宝箱を開けられる人（わかるまでは、出さない）。
  const treasure = new Set<string>();
  const pond = new fishing.FishingPond({
    players: context.players.map((player) => player.id),
    now: context.now,
    random: context.random,
    treasure: (userId) => treasure.has(userId),
  });
  for (const player of context.players) {
    void context.catches
      ?.treasureLeft(player.id)
      .then((left) => {
        if (left) treasure.add(player.id);
      })
      .catch(() => undefined);
  }
  pond.onCatch = (userId, fish) => {
    if (fish.kind === 'treasure') treasure.delete(userId);
    if (!context.catches) return;
    void context.catches
      .record({
        userId,
        species: fish.species,
        kind: fish.kind,
        rarity: fish.rarity,
        length: fish.length,
        weight: fish.weight,
        at: context.now(),
      })
      .then((record) => pond.setCatch(userId, record))
      .catch(() => undefined);
  };
  pond.onDecide = (userId, catchId, keep) => {
    void context.catches?.keep(userId, catchId, keep).catch(() => undefined);
  };
  return {
    view: () => pond.view(),
    act: (userId, action) => pond.act(userId, action),
    // 魚は、いつも動いている。0.1秒ごとに配る。
    tick: () => pond.tick(),
    leave: () => undefined,
    // 1人で遊ぶ釣り場は、出ていくまで終わらない（もう一回・待合へは使わない）。
    over: () => false,
  };
}
