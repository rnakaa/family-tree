import type { GameId } from './games/index.js';

/**
 * 対決の申し込み（rnakaa/family-tree#41）。家族を選んで、ゲームで勝負を申し込む。
 * 受けたら2人だけの部屋ができて、すぐに始まる。60秒たっても返事がなければ取り消す。
 */

/** 対決できるゲーム：チェッカー・チェス・釣りの勝負。 */
export const duelGames = ['checkers', 'chess', 'fishing'] as const satisfies readonly GameId[];
export type DuelGame = (typeof duelGames)[number];

export function isDuelGame(game: string): game is DuelGame {
  return (duelGames as readonly string[]).includes(game);
}

/** 返事を待つ時間。 */
export const DUEL_ANSWER_MS = 60_000;

/**
 * 申し込みのいま：返事待ち・受けた・ことわった・時間切れ・取り消した、
 * 相手が遊んでいる最中・相手がいない（申し込めなかった）。
 */
export type DuelState =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'cancelled'
  | 'busy'
  | 'offline';

export interface DuelView {
  id: string;
  game: DuelGame;
  from: { id: string; name: string };
  to: { id: string; name: string };
  state: DuelState;
  /** 返事の締め切り（サーバーの時計、ミリ秒）。 */
  expiresAt: number;
  /** 受けたときにできた部屋。 */
  room?: string;
}

/** 勝負の種類：ふだんの対局・対決・トーナメント（#42）。 */
export const matchKinds = ['casual', 'duel', 'tournament'] as const;
export type MatchKind = (typeof matchKinds)[number];

/** 2人のあいだの成績（自分から見て）。 */
export interface VersusRecord {
  wins: number;
  losses: number;
  draws: number;
}
