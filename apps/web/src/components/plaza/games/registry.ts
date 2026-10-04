import type { GameId, RoomView } from '@family-tree/plaza';
import type { ComponentType } from 'react';
import { CheckersGame } from './checkers/CheckersGame';
import { ChessGame } from './chess/ChessGame';
import { SubdiveGame } from './subdive/SubdiveGame';
import { TrolleyGame } from './trolley/TrolleyGame';

/** 部屋で遊んでいるときに、ゲームの画面へ渡すもの。 */
export interface GameViewProps {
  room: RoomView;
  /** サーバーから届いたゲームのいま（中身はゲームごとに違う）。 */
  state: unknown;
  selfId: string;
  send: (action: Record<string, unknown>) => void;
}

/** ゲームの画面。M5 以降で1つずつ増やしていく。 */
export const gameViews: Partial<Record<GameId, ComponentType<GameViewProps>>> = {
  checkers: CheckersGame,
  chess: ChessGame,
  subdive: SubdiveGame,
  trolley: TrolleyGame,
};
