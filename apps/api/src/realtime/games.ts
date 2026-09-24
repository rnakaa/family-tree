import type { GameId } from '@family-tree/plaza';

/**
 * 部屋の中で遊ぶゲーム1回ぶん。ルールの判定はここ（サーバー）で行い、画面には結果だけを配る。
 * 各ゲーム（チェッカー・チェス・トロッコ）はこの形で作る。
 */
export interface GameSession {
  /** いまの状態（部屋の全員に配る）。 */
  view(): unknown;
  /** 一手。受け付けて状態が変わったら true。 */
  act(userId: string, action: Record<string, unknown>): boolean;
  /** 時間で進むゲーム（トロッコの7秒など）。状態が変わったら true。 */
  tick?(now: number): boolean;
  /** 遊んでいる人が部屋を出た。 */
  leave?(userId: string): void;
}

export interface SessionContext {
  roomId: string;
  game: GameId;
  players: { id: string; name: string }[];
  now: () => number;
  random: () => number;
  /** ゲームの結果（景品など）をDBへ残す。テストでは何もしない。 */
  reward?: (userIds: string[], game: GameId) => Promise<void>;
}

export type SessionFactory = (context: SessionContext) => GameSession | null;

/** まだ遊べるゲームがない（M5 以降でここに足していく）。 */
export const noGames: SessionFactory = () => null;
