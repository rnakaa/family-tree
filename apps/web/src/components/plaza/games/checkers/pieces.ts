import { checkers } from '@family-tree/plaza';

type Color = checkers.Color;

/**
 * 画面に出しているコマ。サーバーからは盤の文字列しか来ないので、
 * 直前の一手（last）から「どのコマがどこへ跳んで、どれが取られたか」をたどって、
 * 同じコマを同じ部品のまま動かす（跳ねる・転がる動きを見せるため）。
 */
export interface DisplayPiece {
  id: number;
  color: Color;
  king: boolean;
  /** 盤の上のマス。取られて盤の外にあるなら null。 */
  square: number | null;
  /** 取られる前にいたマス（盤から転がり落ちる動きの出発点）。 */
  origin: number | null;
  /** いま見せている動きの道（path[0] が元のマス）。 */
  route: number[] | null;
  /** 取られたのは、その手の何回目のジャンプか。 */
  capturedStep: number | null;
  /** 取られたコマの山の、下から何段目か。 */
  pile: number;
  /** 動き（跳ぶ・取られる）が始まった時刻（performance.now）。 */
  movedAt: number;
  /** この手で王になった（冠がふってくる）。 */
  crownedNow: boolean;
}

export interface DisplayModel {
  pieces: DisplayPiece[];
  ply: number;
  board: string;
}

const PIECES_PER_SIDE = 12;

/** 盤の文字列から、動きのない状態を作る（最初・途中から見はじめたとき）。 */
export function fromState(state: checkers.CheckersState): DisplayModel {
  const board = checkers.decode(state.board);
  const pieces: DisplayPiece[] = [];
  let id = 0;
  board.forEach((piece, square) => {
    if (!piece) return;
    pieces.push({
      id: id++,
      color: piece.color,
      king: piece.king,
      square,
      origin: null,
      route: null,
      capturedStep: null,
      pile: 0,
      movedAt: 0,
      crownedNow: false,
    });
  });
  for (const color of ['black', 'white'] as const) {
    const left = board.filter((piece) => piece?.color === color).length;
    for (let pile = 0; pile < PIECES_PER_SIDE - left; pile++) {
      pieces.push({
        id: id++,
        color,
        king: false,
        square: null,
        origin: null,
        route: null,
        capturedStep: null,
        pile,
        movedAt: 0,
        crownedNow: false,
      });
    }
  }
  return { pieces, ply: state.ply, board: state.board };
}

function boardOf(pieces: DisplayPiece[]): string {
  const board: checkers.Board = Array.from({ length: 64 }, () => null);
  for (const piece of pieces) {
    if (piece.square !== null) board[piece.square] = { color: piece.color, king: piece.king };
  }
  return checkers.encode(board);
}

/** 新しい状態を受け取る。1手ぶん進んだだけなら、その動きを見せる。 */
export function advance(
  model: DisplayModel,
  state: checkers.CheckersState,
  now: number,
): DisplayModel {
  if (state.ply === model.ply && state.board === model.board) return model;
  const last = state.last;
  if (state.ply !== model.ply + 1 || !last) return fromState(state);

  const from = last.path[0]!;
  const to = last.path[last.path.length - 1]!;
  const mover = model.pieces.find((piece) => piece.square === from);
  if (!mover) return fromState(state);
  const piled = (color: Color) =>
    model.pieces.filter((piece) => piece.color === color && piece.square === null).length;
  let added = 0;
  const pieces = model.pieces.map((piece): DisplayPiece => {
    if (piece === mover) {
      return {
        ...piece,
        square: to,
        route: last.path,
        king: piece.king || last.crowned,
        crownedNow: last.crowned,
        movedAt: now,
      };
    }
    const step = piece.square === null ? -1 : last.captures.indexOf(piece.square);
    if (step >= 0) {
      return {
        ...piece,
        square: null,
        origin: piece.square,
        route: null,
        capturedStep: step,
        pile: piled(piece.color) + added++,
        movedAt: now,
        crownedNow: false,
      };
    }
    return { ...piece, route: null, crownedNow: false };
  });
  const next = { pieces, ply: state.ply, board: state.board };
  // たどった結果が盤と合わなければ（取りこぼしなど）、作り直す。
  return boardOf(pieces) === state.board ? next : fromState(state);
}
