import { checkers } from '@family-tree/plaza';
import { boardRewards, type GameSession, type SessionContext } from './games.js';

/** チェッカー1局（rnakaa/family-tree#6）。黒と白は、はじめるたびにくじで決める。 */
export function createCheckers(context: SessionContext): GameSession | null {
  const [first, second] = context.players;
  if (!first || !second) return null;
  const swap = context.random() < 0.5;
  let state = checkers.newGame(swap ? second.id : first.id, swap ? first.id : second.id);
  // 終わったら、2人にコインの報酬（#27）。
  const payout = boardRewards(context, 'checkers');
  return {
    view: () => ({ ...state, rewards: payout.rewards() }),
    act(userId, action) {
      const color = checkers.colorOf(state, userId);
      if (!color) return false;
      const next = checkers.reduce(state, color, action);
      if (!next) return false;
      state = next;
      payout.settle(state);
      return true;
    },
    leave(userId) {
      const color = checkers.colorOf(state, userId);
      if (color) state = checkers.forfeit(state, color);
      payout.settle(state);
    },
    tick: () => payout.changed(),
    over: () => state.status === 'over',
  };
}
