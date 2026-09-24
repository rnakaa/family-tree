import { chess } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';

/** チェス1局（rnakaa/family-tree#7）。白と黒は、はじめるたびにくじで決める。 */
export function createChess(context: SessionContext): GameSession | null {
  const [first, second] = context.players;
  if (!first || !second) return null;
  const swap = context.random() < 0.5;
  const match = new chess.ChessMatch(swap ? second.id : first.id, swap ? first.id : second.id);
  return {
    view: () => match.view(),
    act(userId, action) {
      const color = match.colorOf(userId);
      return color ? match.act(color, action) : false;
    },
    leave(userId) {
      const color = match.colorOf(userId);
      if (color) match.forfeit(color);
    },
    over: () => match.view().status === 'over',
  };
}
