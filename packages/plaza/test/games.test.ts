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
    expect([...gameIds].sort()).toEqual(['checkers', 'chess', 'subdive', 'trolley']);
    expect(gameRules.trolley).toEqual({ minPlayers: 2, maxPlayers: 6, spectators: 0 });
    // みんなの花壇（#45）は、ゲームではなく、入ると移る場所。
    const garden = portals.find((spec) => spec.id === 'garden');
    expect(garden?.game).toBeNull();
    expect(garden?.place).toBe('garden');
    expect(isGameId('garden')).toBe(false);
    // 1人のディープライン（#61）も、部屋を作らずにゲームの画面へ移る場所。
    expect(portals.find((spec) => spec.id === 'deep-line')?.place).toBe('deep-line');
    expect(isGameId('deep-line')).toBe(false);
    expect(portals.find((spec) => spec.id === 'chess')?.place).toBeNull();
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

  it('準備中の入口は、遊べるゲームにも、移る場所にもならない', () => {
    const soon: GameEntry = {
      id: 'soon-somewhere',
      soon: true,
      portal: { x: 0, z: 30 },
      name: 'portal_soon_somewhere',
      lead: 'portal_soon_lead',
      players: { min: 1, max: 1 },
      spectators: 0,
      stage: 'plain',
    };
    const spec = portalsOf([...gameTable, soon]).find(
      (entry) => (entry.id as string) === 'soon-somewhere',
    );
    expect(spec?.game).toBeNull();
    expect(spec?.place).toBeNull();
    expect(playableOf([...gameTable, soon]).map((entry) => entry.id)).not.toContain(
      'soon-somewhere',
    );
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
