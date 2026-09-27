import type { AvatarConfig } from './avatar.js';
import type { MatchKind } from './duels.js';
import { type GameId, gameRules } from './games/index.js';

/**
 * ゲームの部屋（rnakaa/family-tree#5）。入口から入ると、その遊びの部屋へ移る。
 */

export function roomCapacity(game: GameId): number {
  const rule = gameRules[game];
  return rule.maxPlayers + rule.spectators;
}

export type RoomState = 'lobby' | 'playing';

export interface RoomMember {
  id: string;
  name: string;
  avatar: AvatarConfig;
  role: 'player' | 'spectator';
  /** 通信が切れている（少し待ってから部屋から外す）。 */
  away: boolean;
}

export interface RoomView {
  id: string;
  game: GameId;
  host: string;
  state: RoomState;
  members: RoomMember[];
  /** 対決の部屋（2人だけ、#41）なら duel。 */
  kind?: MatchKind;
}

/** いまログインしている人（招待の相手を選ぶのに使う）。 */
export interface OnlineUser {
  id: string;
  name: string;
  avatar: AvatarConfig;
  where: 'plaza' | 'away' | 'room';
  game?: GameId;
  /** 部屋で遊んでいる最中（対決を申し込めない、#41）。 */
  playing?: boolean;
}

export type RoomError =
  | 'room-missing'
  | 'room-full'
  | 'room-busy'
  | 'not-host'
  | 'too-few'
  | 'not-ready';

/** 部屋の名前（URLに出す短い印）。 */
export const ROOM_ID = /^[a-z0-9]{6}$/;

export function newRoomId(random: () => number = Math.random): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += letters[Math.floor(random() * letters.length)];
  return id;
}
