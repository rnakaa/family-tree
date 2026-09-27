import { describe, expect, it } from 'vitest';
import {
  type GameEntry,
  gameIds,
  gameRules,
  gameTable,
  isGameId,
  playableOf,
  portalIds,
  rulesOf,
} from '../src/games/index';
import { portals, portalsOf } from '../src/world';

describe('ゲームの表（#32）', () => {
  it('入口・遊べるゲーム・人数の決まりは、表から作る', () => {
    expect(portalIds).toEqual(gameTable.map((entry) => entry.id));
    expect(portals.map((spec) => spec.id)).toEqual(portalIds);
    expect([...gameIds].sort()).toEqual(['checkers', 'chess', 'fishing', 'trolley']);
    expect(gameRules.trolley).toEqual({ minPlayers: 2, maxPlayers: 6, spectators: 0 });
    // 準備中の入口は、遊べるゲームではない。
    expect(portals.find((spec) => spec.id === 'soon-garden')?.game).toBeNull();
    expect(isGameId('soon-garden')).toBe(false);
    expect(isGameId('chess')).toBe(true);
    expect(isGameId('no-such-game')).toBe(false);
  });

  it('表に1行足すだけで、入口と人数の決まりができる', () => {
    const noop: GameEntry = {
      id: 'noop',
      portal: { x: 0, z: 30 },
      name: 'game_noop',
      lead: 'portal_lead_noop',
      players: { min: 1, max: 1 },
      spectators: 0,
      stage: 'plain',
    };
    const table: readonly GameEntry[] = [...gameTable, noop];
    const built = portalsOf(table);
    const spec = built.find((entry) => (entry.id as string) === 'noop');
    expect(spec?.game).toBe('noop');
    // 入口は広場の真ん中を向き、手前に立つ場所がある。
    expect(spec?.trigger.z).toBeLessThan(30);
    expect(rulesOf(table).noop).toEqual({ minPlayers: 1, maxPlayers: 1, spectators: 0 });
    expect(playableOf(table).map((entry) => entry.id)).toContain('noop');
  });

  it('入口どうしは離れていて、名前と説明の文のキーを持つ', () => {
    for (const entry of gameTable) {
      expect(entry.name).toMatch(/^[a-z_]+$/);
      expect(entry.lead).toMatch(/^[a-z_]+$/);
      expect(entry.players.min).toBeLessThanOrEqual(entry.players.max);
    }
    for (const [index, a] of portals.entries()) {
      for (const b of portals.slice(index + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(8);
      }
    }
  });
});
