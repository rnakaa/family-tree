import { chess } from '@family-tree/plaza';
import { boardRewards, type GameSession, type SessionContext } from './games.js';

/** チェス1局（rnakaa/family-tree#7）。白と黒は、はじめるたびにくじで決める。 */
export function createChess(context: SessionContext): GameSession | null {
  const [first, second] = context.players;
  if (!first || !second) return null;
  const swap = context.random() < 0.5;
  const match = new chess.ChessMatch(swap ? second.id : first.id, swap ? first.id : second.id);
  // 終わったら、2人にコインの報酬（#27）。
  const payout = boardRewards(context, 'chess');
  return {
    view: () => ({ ...match.view(), rewards: payout.rewards() }),
    act(userId, action) {
      const color = match.colorOf(userId);
      const changed = color ? match.act(color, action) : false;
      payout.settle(match.view());
      return changed;
    },
    leave(userId) {
      const color = match.colorOf(userId);
      if (color) match.forfeit(color);
      payout.settle(match.view());
    },
    tick: () => payout.changed(),
    over: () => match.view().status === 'over',
  };
}
