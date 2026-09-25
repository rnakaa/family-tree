import { trolley } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';
import { pickQuestions } from './trolley-questions.js';

/** トロッコ1回ぶん（rnakaa/family-tree#9）。問題は部屋を作った人の言語で出す。 */
export function createTrolley(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  const language = context.locale ?? 'ja';
  const run = new trolley.TrolleyRun({
    players: context.players.map((player) => player.id),
    questions: pickQuestions(language, trolley.ROUNDS, context.random),
    now: context.now,
    random: context.random,
    language,
  });
  // ゴールしたら、全員にレアな服を1つずつ。届いたものから画面に出す。
  run.onGoal = (riders) => {
    if (!context.award) return;
    for (const id of riders) {
      void context
        .award(id)
        .then((item) => {
          if (item) run.setPrize(id, item);
        })
        .catch(() => undefined);
    }
  };
  return {
    view: () => run.view(),
    act(userId, action) {
      if (action.type === 'move') {
        // 位置はまとめて tick で配る（10分の1秒ごと）。
        run.move(userId, action.x, action.z);
        return false;
      }
      if (action.type === 'hop') return run.hop(userId);
      return false;
    },
    tick: () => run.tick(),
    leave: (userId) => run.leave(userId),
    over: () => run.view().status === 'over',
  };
}
