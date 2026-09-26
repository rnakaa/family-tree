import type { GameId, GameResult, GameReward } from '@family-tree/plaza';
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
  /**
   * ゲームが終わったときの報酬（コインと、トロッコのゴールなら宝箱）を払い、届いたものを返す（#27）。
   * いくら払うかは、サービスが決めごと（economy.ts）と1日の上限で決める。同じ key では二度払わない。
   * テストでは渡さない。
   */
  reward?: (claim: RewardClaim) => Promise<GameReward>;
}

/** ゲームが終わったときの、1人ぶんの報酬の頼み（#27）。 */
export type RewardClaim =
  | {
      kind: 'board';
      game: 'chess' | 'checkers';
      userId: string;
      opponentId: string;
      result: GameResult;
      /** 指した手の数（2人あわせて）。すぐ終わった対局には報酬を出さない。 */
      moves: number;
      key: string;
    }
  | {
      kind: 'trolley';
      userId: string;
      /** 正解した問題の数。 */
      correct: number;
      rounds: number;
      /** ゴールした（宝箱が開く）。 */
      goal: boolean;
      key: string;
    };

/** このプロセスで作った1局ごとの通し番号（同じ時刻にもう一回が始まっても、鍵がかぶらない）。 */
let sessionSerial = 0;

/** 1局ごとの報酬の鍵の頭（部屋・始めた時刻・通し番号）。 */
export function sessionKey(context: SessionContext, game: string): string {
  sessionSerial += 1;
  return `${game}:${context.roomId}:${context.now()}:${sessionSerial}`;
}

/** 2人の対局（チェス・チェッカー）の、終わったときの形。 */
interface BoardOutcome {
  status: 'playing' | 'over';
  white: string;
  black: string;
  winner: 'white' | 'black' | null;
  ply: number;
}

/**
 * 2人の対局が終わったら、2人に報酬を頼む（一度だけ）。届いた報酬は rewards() に入り、
 * changed() が true を返したら、部屋のみんなに配り直す。
 */
export function boardRewards(context: SessionContext, game: 'chess' | 'checkers') {
  const rewards: Record<string, GameReward> = {};
  const key = sessionKey(context, game);
  let paid = false;
  let dirty = false;
  return {
    rewards: () => rewards,
    settle(state: BoardOutcome): void {
      if (paid || state.status !== 'over' || !context.reward) return;
      paid = true;
      for (const color of ['white', 'black'] as const) {
        const userId = state[color];
        const result: GameResult =
          state.winner === null ? 'draw' : state.winner === color ? 'win' : 'loss';
        void context
          .reward({
            kind: 'board',
            game,
            userId,
            opponentId: color === 'white' ? state.black : state.white,
            result,
            moves: state.ply,
            key: `${key}:${userId}`,
          })
          .then((reward) => {
            rewards[userId] = reward;
            dirty = true;
          })
          .catch(() => undefined);
      }
    },
    changed(): boolean {
      const was = dirty;
      dirty = false;
      return was;
    },
  };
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
