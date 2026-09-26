import type { GameId } from '@family-tree/plaza';
import { createCheckers } from './checkers.js';
import { createChess } from './chess.js';
import { createTrolley } from './trolley.js';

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
  /** 勝ち負けがついた（もう一回・待合へ戻る、を受け付ける）。 */
  over?(): boolean;
}

export interface SessionContext {
  roomId: string;
  game: GameId;
  players: { id: string; name: string }[];
  /** 部屋を作った人（ホスト）の言語。クイズはこの言語で出す。 */
  locale?: string;
  now: () => number;
  random: () => number;
  /** 景品のレアな服を1つ贈り、その服を返す（DB）。テストでは渡さない。 */
  award?: (userId: string) => Promise<string | null>;
  /**
   * コインの報酬を払い、実際に払った量を返す（1日の上限で削られると少なくなる、#22）。
   * 同じ key では二度払わない。テストでは渡さない。
   */
  reward?: (
    userId: string,
    amount: number,
    options: { key: string; ref: string; counterparty?: string },
  ) => Promise<number>;
}

export type SessionFactory = (context: SessionContext) => GameSession | null;

/** 遊べるゲームがない（テスト用）。 */
export const noGames: SessionFactory = () => null;

/** ゲームごとの1局を作る。まだできていないゲームは null（「準備中」と出る）。 */
export const createGameSession: SessionFactory = (context) => {
  switch (context.game) {
    case 'checkers':
      return createCheckers(context);
    case 'chess':
      return createChess(context);
    case 'trolley':
      return createTrolley(context);
    default:
      return null;
  }
};
