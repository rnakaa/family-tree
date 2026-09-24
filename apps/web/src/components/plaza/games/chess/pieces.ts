import { chess } from '@family-tree/plaza';

type Color = chess.Color;
type PieceType = chess.PieceType;

/**
 * 画面に出している駒。直前の一手から「どの駒がどこへ動き、どれが取られたか」をたどって、
 * 同じ駒を同じ部品のまま動かす。キャスリングのルーク、アンパッサン、昇格もたどる。
 */
export interface DisplayPiece {
  id: number;
  color: Color;
  type: PieceType;
  /** 盤の上のマス。取られたら null。 */
  square: number | null;
  /** 動き出したマス（取られた駒は、取られたときにいたマス）。 */
  from: number | null;
  movedAt: number;
  /** 動き出すまでの待ち（キャスリングのルークは、キングのあとに動く）。 */
  delay: number;
  /** 取られた駒の列の、何番目か。 */
  pile: number;
  /** 昇格した（ポーンから変わる）。 */
  promoted: boolean;
}

export interface DisplayModel {
  pieces: DisplayPiece[];
  ply: number;
  fen: string;
}

const initialCount: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const pileOrder: PieceType[] = ['q', 'r', 'b', 'n', 'p'];

function placement(fen: string): string {
  return fen.split(' ')[0] ?? '';
}

export function fromState(state: chess.ChessState): DisplayModel {
  const board = chess.boardFromFen(state.fen);
  const pieces: DisplayPiece[] = [];
  let id = 0;
  const base = { from: null, movedAt: 0, delay: 0, pile: 0, promoted: false };
  board.forEach((piece, square) => {
    if (piece) pieces.push({ ...base, id: id++, color: piece.color, type: piece.type, square });
  });
  // 盤にない駒は、取られて横に並んでいる（昇格があると数がずれるが、見た目だけのこと）。
  for (const color of ['white', 'black'] as const) {
    let pile = 0;
    for (const type of pileOrder) {
      const left = board.filter((piece) => piece?.color === color && piece.type === type).length;
      for (let i = left; i < initialCount[type]; i++) {
        pieces.push({ ...base, id: id++, color, type, square: null, pile: pile++ });
      }
    }
  }
  return { pieces, ply: state.ply, fen: state.fen };
}

function placementOf(pieces: DisplayPiece[]): string {
  const board = Array.from({ length: 64 }, () => '');
  for (const piece of pieces) {
    if (piece.square === null) continue;
    board[piece.square] = piece.color === 'white' ? piece.type.toUpperCase() : piece.type;
  }
  const rows: string[] = [];
  for (let row = 0; row < 8; row++) {
    let text = '';
    let empty = 0;
    for (let col = 0; col < 8; col++) {
      const letter = board[row * 8 + col]!;
      if (!letter) {
        empty++;
        continue;
      }
      if (empty) text += empty;
      empty = 0;
      text += letter;
    }
    if (empty) text += empty;
    rows.push(text);
  }
  return rows.join('/');
}

/** 新しい状態を受け取る。1手ぶん進んだだけなら、その動きを見せる。 */
export function advance(model: DisplayModel, state: chess.ChessState, now: number): DisplayModel {
  if (state.ply === model.ply && state.fen === model.fen) return model;
  const last = state.last;
  if (state.ply !== model.ply + 1 || !last) return fromState(state);

  const mover = model.pieces.find((piece) => piece.square === last.from);
  if (!mover) return fromState(state);
  const victim =
    last.capturedAt !== null
      ? model.pieces.find((piece) => piece.square === last.capturedAt && piece !== mover)
      : undefined;
  const rook = last.castle
    ? model.pieces.find((piece) => piece.square === last.castle!.from)
    : undefined;
  const piled = (color: Color) =>
    model.pieces.filter((piece) => piece.color === color && piece.square === null).length;

  const pieces = model.pieces.map((piece): DisplayPiece => {
    if (piece === mover) {
      return {
        ...piece,
        square: last.to,
        from: last.from,
        movedAt: now,
        delay: 0,
        type: last.promotion ?? piece.type,
        promoted: !!last.promotion,
      };
    }
    if (piece === rook && last.castle) {
      return {
        ...piece,
        square: last.castle.to,
        from: last.castle.from,
        movedAt: now,
        delay: 0.22,
      };
    }
    if (piece === victim) {
      return {
        ...piece,
        square: null,
        from: last.capturedAt,
        movedAt: now,
        delay: 0,
        pile: piled(piece.color),
        promoted: false,
      };
    }
    return { ...piece, from: null, promoted: false };
  });
  const next = { pieces, ply: state.ply, fen: state.fen };
  return placementOf(pieces) === placement(state.fen) ? next : fromState(state);
}
