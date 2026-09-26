import { fishing } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';

/**
 * 釣り場（rnakaa/family-tree#33）。どの魚がいつ食いつくか、釣れたかどうかは、ここ（サーバー）で決める。
 * 釣れたら記録係（catches）に渡し、初めての種類かどうかと、もらったコインを画面に届ける。
 */
export function createFishing(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  const pond = new fishing.FishingPond({
    players: context.players.map((player) => player.id),
    now: context.now,
    random: context.random,
  });
  pond.onCatch = (userId, fish) => {
    if (!context.catches) return;
    void context.catches
      .record({
        userId,
        species: fish.species,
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
