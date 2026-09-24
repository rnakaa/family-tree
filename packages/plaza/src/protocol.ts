import type { AvatarConfig } from './avatar.js';

/**
 * ひろばの WebSocket でやり取りする形。
 * 位置は1秒に10回ほど届くので、短い配列にして送る量を減らしている。
 */

/** 0: 立ち止まる、1: 歩く、2: 走る */
export type MoveMode = 0 | 1 | 2;

/** [人のID, x, z, 向き, 歩き方] */
export type PoseTuple = [id: string, x: number, z: number, rotation: number, mode: MoveMode];

export interface PlayerInfo {
  /** アカウントのID。 */
  id: string;
  name: string;
  avatar: AvatarConfig;
  /** 頭の上の吹き出し（M3）。 */
  bubble: string | null;
}

/** 身ぶり。手を振る・ジャンプ・くるっと回る・うなずく・おどる。 */
export const emotes = ['wave', 'jump', 'spin', 'nod', 'dance'] as const;
export type Emote = (typeof emotes)[number];

export type ClientMessage =
  | { t: 'move'; x: number; z: number; r: number; m: MoveMode }
  | { t: 'emote'; e: Emote }
  /** 頭の上の吹き出し。空なら消す。 */
  | { t: 'bubble'; text: string }
  /** 見た目を保存したので、DBから読み直してみんなに配ってほしい。 */
  | { t: 'avatar' }
  | { t: 'ping'; ts: number };

export type ServerMessage =
  | { t: 'welcome'; self: string; players: PlayerInfo[]; poses: PoseTuple[]; now: number }
  | { t: 'join'; player: PlayerInfo; pose: PoseTuple }
  | { t: 'leave'; id: string }
  | { t: 'state'; now: number; poses: PoseTuple[] }
  | { t: 'emote'; id: string; e: Emote }
  | { t: 'bubble'; id: string; text: string | null }
  | { t: 'avatar'; id: string; avatar: AvatarConfig }
  /** 行けない場所へ動こうとしたときに、正しい位置へ戻す。 */
  | { t: 'correct'; x: number; z: number }
  /** 同じ人が別のタブで入り直した。古い方はここで止まる。 */
  | { t: 'replaced' }
  | { t: 'pong'; ts: number; now: number };

/** 接続を閉じるときの理由（画面が「つなぎ直すか」を決めるのに使う）。 */
export const CloseCode = {
  /** 別のタブで開き直した。自動ではつなぎ直さない。 */
  replaced: 4001,
  /** サーバーの再起動など。つなぎ直してよい。 */
  restarting: 4002,
  /** 送りすぎ・壊れたデータ。 */
  misbehaving: 4003,
} as const;

/** 送る数を小さくする（小数2桁で十分）。 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
