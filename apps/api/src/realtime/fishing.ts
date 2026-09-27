import { fishing } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';

/**
 * 釣り場（rnakaa/family-tree#33・#34）。どの魚がいつ食いつくか、釣れたかどうかは、ここ（サーバー）で決める。
 * 釣れたら記録係（catches）に渡し、初めての種類かどうか・家族の記録・宝箱の中身を画面に届ける。
 * 対決の釣り場は、釣りの勝負（#41）：決めた時間のあいだに釣った魚の重さの合計で、勝ち負けを決める。
 */
export function createFishing(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  const contest: fishing.FishingContest | null =
    context.kind === 'duel'
      ? {
          endsAt: context.now() + fishing.CONTEST_MS,
          scores: Object.fromEntries(
            context.players.map((player) => [player.id, fishing.emptyScore()]),
          ),
          over: false,
          winner: null,
        }
      : null;
  /** 勝負を終わりにして、勝ち負けを残す。 */
  const finish = (winner: string | null, counted: boolean) => {
    if (!contest || contest.over) return;
    contest.over = true;
    contest.winner = winner;
    context.record?.({ players: Object.keys(contest.scores), winner, counted });
  };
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
    // 勝負のあいだに釣った魚だけを数える（はずれと宝箱は数えない）。
    const score = contest?.scores[userId];
    if (contest && score && !contest.over && fish.kind === 'fish') {
      contest.scores[userId] = fishing.addCatch(score, fish);
    }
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
    view: () => (contest ? { ...pond.view(), contest } : pond.view()),
    act: (userId, action) => {
      if (contest) {
        // 勝負が終わったら、釣った魚をとっておくか決めるだけ。勝負のあいだは、手伝えない。
        if (contest.over && action.type !== 'decide') return false;
        if (action.type === 'help') return false;
      }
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
    // 魚は、いつも動いている。0.1秒ごとに配る。勝負は、時間が来たら終わる。
    tick: () => {
      const changed = pond.tick();
      if (contest && !contest.over && context.now() >= contest.endsAt) {
        finish(fishing.contestWinner(contest.scores), true);
        return true;
      }
      return changed;
    },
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
      // 勝負の途中で出ていったら、残った人の勝ち（実績とおまけには数えない）。
      if (contest && !contest.over) {
        finish(Object.keys(contest.scores).find((id) => id !== userId) ?? null, false);
      }
    },
    // 1人で遊ぶ釣り場は、出ていくまで終わらない（もう一回・待合へは使わない）。勝負は時間で終わる。
    over: () => contest?.over ?? false,
  };
}
