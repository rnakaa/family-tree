import type { GameId, GameResult, GameReward, MatchKind } from '@family-tree/plaza';
import { boardGameRewards } from '@family-tree/plaza';
import type { CatchClaim, CatchRecord, LoadedTackle } from '../services/fishing.js';
import { createCheckers } from './checkers.js';
import { createChess } from './chess.js';
import { createFishing } from './fishing.js';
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
  /** 途中から入れるゲーム（#36）で、遊ぶ人が加わった。状態が変わったら true。 */
  join?(player: { id: string; name: string }): boolean;
  /** 勝ち負けがついた（もう一回・待合へ戻る、を受け付ける）。 */
  over?(): boolean;
}

export interface SessionContext {
  roomId: string;
  game: GameId;
  players: { id: string; name: string }[];
  /** 部屋を作った人（ホスト）の言語。クイズはこの言語で出す。 */
  locale?: string;
  /** いまのホスト（出ていくと、ほかの人に代わる）。 */
  host?: () => string;
  /** 勝負の種類（ふだん・対決・トーナメント、#41）。対決の釣り場は、釣りの勝負になる。 */
  kind?: MatchKind;
  /**
   * 勝ち負けがついた（1局に一度だけ呼ぶ、#41）。winner は勝った人（引き分けなら null）。
   * counted は、実績とおまけに数える勝負か（すぐ終わった対局は数えない）。
   */
  record?: (result: { players: string[]; winner: string | null; counted: boolean }) => void;
  now: () => number;
  random: () => number;
  /**
   * ゲームが終わったときの報酬（コインと、トロッコのゴールなら宝箱）を払い、届いたものを返す（#27）。
   * いくら払うかは、サービスが決めごと（economy.ts）と1日の上限で決める。同じ key では二度払わない。
   * テストでは渡さない。
   */
  reward?: (claim: RewardClaim) => Promise<GameReward>;
  /** 釣った魚の記録係（#33・#34）。 */
  catches?: {
    record: (claim: CatchClaim) => Promise<CatchRecord>;
    keep: (userId: string, catchId: string, keep: boolean) => Promise<void>;
    /** 今日まだ宝箱を開けられるか。 */
    treasureLeft: (userId: string) => Promise<boolean>;
    /** ボートで沖に出た（#36、実績に数える）。 */
    boat?: (userIds: string[]) => Promise<void>;
  };
  /** 釣り道具とエサ（#35）：選んである道具を読む・エサを1つ使う。 */
  tackle?: {
    load: (userId: string) => Promise<LoadedTackle>;
    useBait: (userId: string, itemId: string) => Promise<boolean>;
  };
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
      /** コマを1つも取られずに勝った（チェッカー、実績 #29）。 */
      flawless: boolean;
      /** ポーンをクイーンにした（チェス、実績 #29）。 */
      promoted: boolean;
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
      /** いっしょに乗っていた人（自分も入る、実績 #29）。 */
      riders: readonly string[];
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
  /** チェッカーの盤（「.」空き、b/w コマ、B/W 王）。 */
  board?: string;
  /** チェスの指した手（SAN。白から交互）。 */
  history?: string[];
}

/** チェッカーのはじめのコマの数（1人ぶん）。 */
const CHECKERS_PIECES = 12;

/** その色のコマの数（チェッカー）。 */
function piecesOf(board: string, color: 'white' | 'black'): number {
  const marks = color === 'white' ? /[wW]/g : /[bB]/g;
  return board.match(marks)?.length ?? 0;
}

/** その色がポーンをクイーンにしたか（チェス。白は偶数番目、黒は奇数番目の手）。 */
function promotedQueen(history: string[], color: 'white' | 'black'): boolean {
  return history.some(
    (san, index) => (index % 2 === 0) === (color === 'white') && san.includes('=Q'),
  );
}

/**
 * 2人の対局が終わったら、2人に報酬を頼む（一度だけ）。届いた報酬は rewards() に入り、
 * changed() が true を返したら、部屋のみんなに配り直す。
 */
export function boardRewards(context: SessionContext, game: 'chess' | 'checkers') {
  const rewards: Record<string, GameReward> = {};
  const key = sessionKey(context, game);
  let settled = false;
  let dirty = false;
  return {
    rewards: () => rewards,
    settle(state: BoardOutcome): void {
      if (settled || state.status !== 'over') return;
      settled = true;
      // 勝ち負けを残す（#41）。
      context.record?.({
        players: [state.white, state.black],
        winner: state.winner === null ? null : state[state.winner],
        counted: state.ply >= boardGameRewards[game].minMoves,
      });
      if (!context.reward) return;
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
            flawless:
              result === 'win' &&
              state.board !== undefined &&
              piecesOf(state.board, color) === CHECKERS_PIECES,
            promoted: state.history !== undefined && promotedQueen(state.history, color),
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

/**
 * ゲームごとの1局の作り方（#32）。ゲームの表（packages/plaza の games/index.ts）に足したら、ここにも1つ足す。
 * ないゲームは、部屋には入れるが始められない（「準備中」と出る）。
 */
export const gameSessions: Partial<Record<GameId, SessionFactory>> = {
  checkers: createCheckers,
  chess: createChess,
  trolley: createTrolley,
  fishing: createFishing,
};

/** ゲームごとの1局を作る。 */
export const createGameSession: SessionFactory = (context) =>
  gameSessions[context.game]?.(context) ?? null;
