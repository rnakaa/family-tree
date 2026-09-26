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
  // 付けているエサと残りの数（ただのミミズなら null）。
  const baits = new Map<string, { itemId: string; count: number } | null>();
  /** 選んである道具を読み直す（入ったとき・道具を選び直したとき）。 */
  const loadTackle = (userId: string) =>
    context.tackle
      ?.load(userId)
      .then((loaded) => {
        baits.set(userId, loaded.bait);
        pond.setTackle(userId, loaded.tackle);
      })
      .catch(() => undefined);
  /** 釣る人が加わった（最初の人・途中から入った人）：宝箱と道具を読む。 */
  const welcome = (userId: string) => {
    void context.catches
      ?.treasureLeft(userId)
      .then((left) => {
        if (left) treasure.add(userId);
      })
      .catch(() => undefined);
    void loadTackle(userId);
  };
  for (const player of context.players) welcome(player.id);
  pond.onBoat = (userIds) => {
    void context.catches?.boat?.(userIds).catch(() => undefined);
  };
  // 投げるたびに、エサを1つ使う。
  pond.onCast = (userId) => {
    const bait = baits.get(userId);
    if (!bait || !context.tackle) return;
    bait.count -= 1;
    void context.tackle
      .useBait(userId, bait.itemId)
      .then((used) => {
        if (!used) bait.count = 0;
      })
      .catch(() => undefined);
  };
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
        helpers: fish.helpers,
      })
      .then((record) => pond.setCatch(userId, record))
      .catch(() => undefined);
  };
  pond.onDecide = (userId, catchId, keep) => {
    void context.catches?.keep(userId, catchId, keep).catch(() => undefined);
  };
  return {
    view: () => pond.view(),
    act: (userId, action) => {
      // ボートを出す・岸に戻るのは、ホストだけ（#36）。
      if (action.type === 'boat' || action.type === 'shore') {
        if (context.host && context.host() !== userId) return false;
        return action.type === 'boat' ? pond.launchBoat() : pond.returnToShore();
      }
      if (action.type === 'gear') {
        // 画面で道具を選び直した（選んだ物は、持ち物の場所として保存ずみ）。
        void loadTackle(userId);
        return false;
      }
      if (action.type === 'cast' && baits.get(userId)?.count === 0) {
        // エサを使いきった：ただのミミズで投げる。
        baits.set(userId, null);
        pond.setTackle(userId, { ...fishing.freeBait });
      }
      return pond.act(userId, action);
    },
    // 魚は、いつも動いている。0.1秒ごとに配る。
    tick: () => pond.tick(),
    // 途中から入った人・出ていった人（#36）。1人になったら岸に戻る。
    join: (player) => {
      if (!pond.addAngler(player.id)) return false;
      welcome(player.id);
      return true;
    },
    leave: (userId) => {
      treasure.delete(userId);
      baits.delete(userId);
      pond.removeAngler(userId);
    },
    // 1人で遊ぶ釣り場は、出ていくまで終わらない（もう一回・待合へは使わない）。
    over: () => false,
  };
}
