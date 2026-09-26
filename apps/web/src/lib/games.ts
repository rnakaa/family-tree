import { type GameId, gameEntry, type PortalId } from '@family-tree/plaza';
import * as m from '@/paraglide/messages.js';

/**
 * ゲームと入口の名前・説明（#32）。文のキーはゲームの表（packages/plaza の games/index.ts）にあり、
 * 文そのものは messages の3つの言語にある。
 */
const messages = m as unknown as Record<string, (() => string) | undefined>;

function textFor(key: string): string {
  return messages[key]?.() ?? key;
}

/** 入口の名前（準備中の入口も）。 */
export function portalName(id: PortalId): string {
  return textFor(gameEntry(id).name);
}

/** 入口の前で出す説明。 */
export function portalLead(id: PortalId): string {
  return textFor(gameEntry(id).lead);
}

/** ゲームの名前。 */
export function gameName(game: GameId): string {
  return portalName(game);
}
