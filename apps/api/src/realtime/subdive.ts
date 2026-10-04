import { subdive } from '@family-tree/plaza';
import type { GameSession, SessionContext } from './games.js';

/**
 * 潜水艇1回ぶん（ディープラインの2人で遊ぶモード、rnakaa/family-tree#61）。
 * 動きはサーバーで 1/20 秒ずつ計算し、10分の1秒ごとに部屋の2人へ配る。
 */
export function createSubdive(context: SessionContext): GameSession | null {
  if (context.players.length === 0) return null;
  const run = new subdive.SubdiveRun({ players: context.players, random: context.random });
  return {
    view: () => run.view(),
    act(userId, action) {
      if (action.type === 'steer') return run.steer(userId, action.x, action.y);
      if (action.type === 'net') return run.throwNet(userId);
      // 強化の段階（値はサーバーの表で決める。潜る前だけ）。
      if (action.type === 'loadout') return run.loadout(userId, action);
      return false;
    },
    tick: (now) => run.tick(now),
    leave: (userId) => run.leave(userId),
    over: () => run.view().status === 'over',
  };
}
