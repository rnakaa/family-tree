import { Chess, type Move } from 'chess.js';

/**
 * チェス（rnakaa/family-tree#7）。ルールの判定は chess.js（BSD-2-Clause）に任せる。
 * キャスリング・アンパッサン・昇格・チェックメイト・ステイルメイト・千日手・50手ルール・
 * 駒不足の引き分けまで、chess.js が見る。
 *
 * マスは 0〜63 の番号でも扱う（0 が a8、63 が h1。チェッカーと同じく上の段から）。
 */

export type Color = 'white' | 'black';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Promotion = 'q' | 'r' | 'b' | 'n';

export interface ChessPiece {
  color: Color;
  type: PieceType;
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'insufficient'
  | 'fifty-moves'
  | 'resign'
  | 'left'
  | 'agreed';

export interface LastMove {
  from: number;
  to: number;
  color: Color;
  piece: PieceType;
  /** 取った駒と、その駒がいたマス（アンパッサンでは to と違う）。 */
  captured: PieceType | null;
  capturedAt: number | null;
  promotion: PieceType | null;
  /** キャスリングで一緒に動いたルーク。 */
  castle: { from: number; to: number } | null;
  san: string;
}

export interface ChessState {
  fen: string;
  turn: Color;
  white: string;
  black: string;
  status: 'playing' | 'over';
  /** 勝った色。終わっていて null なら引き分け。 */
  winner: Color | null;
  reason: EndReason | null;
  last: LastMove | null;
  /** 手番の側のキングがチェックされている。 */
  check: boolean;
  drawOffer: Color | null;
  ply: number;
  /** 指した手（SAN）。 */
  history: string[];
}

export const promotions: Promotion[] = ['q', 'r', 'b', 'n'];

const SQUARE = /^[a-h][1-8]$/;

export function opponent(color: Color): Color {
  return color === 'white' ? 'black' : 'white';
}

/** 'a8' → 0、'h1' → 63。 */
export function squareIndex(name: string): number {
  const col = name.charCodeAt(0) - 97;
  const row = 8 - Number(name[1]);
  return row * 8 + col;
}

export function squareName(index: number): string {
  return `${String.fromCharCode(97 + (index % 8))}${8 - Math.floor(index / 8)}`;
}

function colorFrom(short: 'w' | 'b'): Color {
  return short === 'w' ? 'white' : 'black';
}

/** 盤の64マス（上の段から）。 */
export function boardFromFen(fen: string): (ChessPiece | null)[] {
  const board: (ChessPiece | null)[] = [];
  const placement = fen.split(' ')[0] ?? '';
  for (const row of placement.split('/')) {
    for (const letter of row) {
      const empty = Number(letter);
      if (empty > 0) {
        for (let i = 0; i < empty; i++) board.push(null);
      } else {
        const lower = letter.toLowerCase() as PieceType;
        board.push({ color: letter === lower ? 'black' : 'white', type: lower });
      }
    }
  }
  return board;
}

export interface Target {
  to: number;
  capture: boolean;
  /** 昇格する手（駒を選ぶ）。 */
  promotion: boolean;
}

/** そのマスの駒が行けるマス（画面で光らせる）。 */
export function legalTargets(fen: string, from: number): Target[] {
  const chess = new Chess(fen);
  const moves = chess.moves({ square: squareName(from) as never, verbose: true }) as Move[];
  const targets = new Map<number, Target>();
  for (const move of moves) {
    const to = squareIndex(move.to);
    targets.set(to, {
      to,
      capture: !!move.captured,
      promotion: !!move.promotion || (targets.get(to)?.promotion ?? false),
    });
  }
  return [...targets.values()];
}

/** 手番の側で、動かせる駒のあるマス。 */
export function movableSquares(fen: string): number[] {
  const chess = new Chess(fen);
  return [
    ...new Set((chess.moves({ verbose: true }) as Move[]).map((move) => squareIndex(move.from))),
  ];
}

function describe(move: Move): LastMove {
  const from = squareIndex(move.from);
  const to = squareIndex(move.to);
  let castle: LastMove['castle'] = null;
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    const row = Math.floor(from / 8);
    castle = move.isKingsideCastle()
      ? { from: row * 8 + 7, to: row * 8 + 5 }
      : { from: row * 8, to: row * 8 + 3 };
  }
  // アンパッサンで取るポーンは、動いた先の列の、元の段にいる。
  const capturedAt = move.captured
    ? move.isEnPassant()
      ? Math.floor(from / 8) * 8 + (to % 8)
      : to
    : null;
  return {
    from,
    to,
    color: colorFrom(move.color),
    piece: move.piece,
    captured: move.captured ?? null,
    capturedAt,
    promotion: move.promotion ?? null,
    castle,
    san: move.san,
  };
}

/**
 * 1局ぶん。chess.js の盤を持ち、千日手を見るために手の流れも覚えておく。
 * 画面へは view() の形（JSON にできる）で配る。
 */
export class ChessMatch {
  private readonly chess: Chess;
  private state: ChessState;

  constructor(white: string, black: string, fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.state = {
      fen: this.chess.fen(),
      turn: colorFrom(this.chess.turn()),
      white,
      black,
      status: 'playing',
      winner: null,
      reason: null,
      last: null,
      check: this.chess.inCheck(),
      drawOffer: null,
      ply: 0,
      history: [],
    };
  }

  view(): ChessState {
    return this.state;
  }

  colorOf(userId: string): Color | null {
    if (this.state.white === userId) return 'white';
    if (this.state.black === userId) return 'black';
    return null;
  }

  /**
   * 一手を受け付ける。受け付けたら true。
   * action: { type: 'move', from, to, promotion? } | { type: 'resign' } | { type: 'offer-draw' }
   *       | { type: 'accept-draw' } | { type: 'decline-draw' }
   */
  act(color: Color, action: Record<string, unknown>): boolean {
    const state = this.state;
    if (state.status !== 'playing') return false;
    switch (action.type) {
      case 'move':
        return this.move(color, action);
      case 'resign':
        this.finish(opponent(color), 'resign');
        return true;
      case 'offer-draw':
        if (state.drawOffer) return false;
        this.state = { ...state, drawOffer: color };
        return true;
      case 'accept-draw':
        if (state.drawOffer !== opponent(color)) return false;
        this.finish(null, 'agreed');
        return true;
      case 'decline-draw':
        if (state.drawOffer !== opponent(color)) return false;
        this.state = { ...state, drawOffer: null };
        return true;
      default:
        return false;
    }
  }

  /** 遊んでいる人が抜けた。残った方の勝ち。 */
  forfeit(color: Color): void {
    if (this.state.status === 'playing') this.finish(opponent(color), 'left');
  }

  private move(color: Color, action: Record<string, unknown>): boolean {
    if (this.state.turn !== color) return false;
    const { from, to, promotion } = action;
    if (typeof from !== 'string' || typeof to !== 'string') return false;
    if (!SQUARE.test(from) || !SQUARE.test(to)) return false;
    if (promotion !== undefined && !promotions.includes(promotion as Promotion)) return false;
    let move: Move;
    try {
      move = this.chess.move({
        from,
        to,
        ...(promotion ? { promotion: promotion as string } : {}),
      });
    } catch {
      return false;
    }
    const chess = this.chess;
    this.state = {
      ...this.state,
      fen: chess.fen(),
      turn: colorFrom(chess.turn()),
      last: describe(move),
      check: chess.inCheck(),
      drawOffer: null,
      ply: this.state.ply + 1,
      history: [...this.state.history, move.san],
    };
    if (chess.isCheckmate()) this.finish(color, 'checkmate');
    else if (chess.isStalemate()) this.finish(null, 'stalemate');
    else if (chess.isInsufficientMaterial()) this.finish(null, 'insufficient');
    else if (chess.isThreefoldRepetition()) this.finish(null, 'repetition');
    else if (chess.isDrawByFiftyMoves()) this.finish(null, 'fifty-moves');
    return true;
  }

  private finish(winner: Color | null, reason: EndReason): void {
    this.state = { ...this.state, status: 'over', winner, reason, drawOffer: null };
  }
}
