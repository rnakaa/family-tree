import { trolley } from '@family-tree/plaza';
import { type GameSession, type SessionContext, sessionKey } from './games.js';
import { pickQuestions, QuestionMemory } from './trolley-questions.js';

/** 続けて遊んでも同じ問題が出にくいよう、この人に最近出した問題をおぼえておく。 */
const memory = new QuestionMemory();

/** トロッコ1回ぶん（rnakaa/family-tree#9）。問題は3つの言語で配り、画面がそれぞれの言語で出す。 */
export function createTrolley(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  const players = context.players.map((player) => player.id);
  const questions = pickQuestions(trolley.ROUNDS, context.random, (id) =>
    memory.lastSeen(players, id),
  );
  memory.remember(
    players,
    questions.map((question) => question.id),
  );
  const run = new trolley.TrolleyRun({
    players,
    questions,
    now: context.now,
    random: context.random,
  });
  // 終わったら、乗っていた全員に報酬（正解の数に応じたコインと、ゴールなら宝箱、#27）。
  // 届いたものから画面に出す。
  const key = sessionKey(context, 'trolley');
  run.onFinish = (riders, correct, goal) => {
    if (!context.reward) return;
    const rounds = run.view().rounds;
    for (const id of riders) {
      void context
        .reward({
          kind: 'trolley',
          userId: id,
          correct,
          rounds,
          goal,
          riders,
          key: `${key}:${id}`,
        })
        .then((reward) => run.setReward(id, reward))
        .catch(() => undefined);
    }
  };
  return {
    view: () => run.view(),
    act(userId, action) {
      if (action.type === 'move') {
        // 位置はまとめて tick で配る（10分の1秒ごと）。
        run.move(userId, action.x, action.z, action.heading);
        return false;
      }
      if (action.type === 'hop') return run.hop(userId);
      if (action.type === 'ready') return run.ready(userId, action.side);
      return false;
    },
    tick: () => run.tick(),
    leave: (userId) => run.leave(userId),
    over: () => run.view().status === 'over',
  };
}
