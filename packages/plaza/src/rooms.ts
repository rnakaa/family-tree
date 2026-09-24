import type { AvatarConfig } from './avatar.js';
import type { GameId } from './world.js';

/**
 * ゲームの部屋（rnakaa/family-tree#5）。入口から入ると、その遊びの部屋へ移る。
 */

export const gameIds = ['checkers', 'chess', 'trolley'] as const satisfies readonly GameId[];

export interface GameRule {
  /** 始めるのに要る人数と、遊べる最大の人数。 */
  minPlayers: number;
  maxPlayers: number;
  /** 見ているだけの人を何人まで入れるか。 */
  spectators: number;
}

export const gameRules: Record<GameId, GameRule> = {
  checkers: { minPlayers: 2, maxPlayers: 2, spectators: 6 },
  chess: { minPlayers: 2, maxPlayers: 2, spectators: 6 },
  trolley: { minPlayers: 2, maxPlayers: 6, spectators: 0 },
};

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
}

/** いまログインしている人（招待の相手を選ぶのに使う）。 */
export interface OnlineUser {
  id: string;
  name: string;
  avatar: AvatarConfig;
  where: 'plaza' | 'away' | 'room';
  game?: GameId;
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
