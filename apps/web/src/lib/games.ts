import type { GameId } from '@family-tree/plaza';
import * as m from '@/paraglide/messages.js';

/** ゲームの名前（画面の言語で）。 */
const names: Record<GameId, () => string> = {
  checkers: m.game_checkers,
  chess: m.game_chess,
  trolley: m.game_trolley,
};

export function gameName(game: GameId): string {
  return names[game]();
}
