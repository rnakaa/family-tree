/**
 * チェッカー（rnakaa/family-tree#6）。8×8の盤の黒いマスだけを使う、イギリス式のルール。
 *
 * - 先手は黒。黒は下（7段目の側）から上へ、白は上から下へ進む
 * - ふつうのコマは斜め前へ1マス。取るのも前向きだけ
 * - 取れるときは必ず取る。続けて取れるなら、取りきるまで続ける
 * - 向こう端に着くと王になり、後ろへも進めて取れる（1マスずつ）
 * - 取っている途中で王になったら、その手はそこで終わる
 * - 動かせる手がなくなった方の負け
 *
 * サーバーはこれで一手ずつ判定し、画面は同じ関数で「動かせるマス」を光らせる。
 */

export type Color = 'black' | 'white';

export interface Piece {
  color: Color;
  king: boolean;
}

/** 盤。index = 段 * 8 + 列。0段目が上（白の陣地）。 */
export type Board = (Piece | null)[];

export const SIZE = 8;

/** 一手。path[0] が動かすコマ、そのあとが着地する順のマス。 */
export interface Move {
  path: number[];
  /** 取ったコマのマス（取った順）。 */
  captures: number[];
  /** この手で王になった。 */
  crowned: boolean;
}

export type EndReason = 'no-moves' | 'resign' | 'left' | 'agreed' | 'no-progress';

export interface CheckersState {
  /** 盤を64文字で。「.」空き、b/w コマ、B/W 王。 */
  board: string;
  turn: Color;
  black: string;
  white: string;
  status: 'playing' | 'over';
  /** 勝った色。終わっていて null なら引き分け。 */
  winner: Color | null;
  reason: EndReason | null;
  /** 直前の一手（画面が動きを見せるのに使う）。 */
  last: (Move & { color: Color }) | null;
  /** 引き分けを申し出ている色。 */
  drawOffer: Color | null;
  /** 取りもせず、ふつうのコマも動かさなかった手数（増えすぎたら引き分け）。 */
  quiet: number;
  /** 指した手の数。 */
  ply: number;
}

/** 取らず・ふつうのコマも動かさない手が、2人あわせてこれだけ続いたら引き分け。 */
export const NO_PROGRESS_LIMIT = 80;

export function opponent(color: Color): Color {
  return color === 'black' ? 'white' : 'black';
}

export function rowOf(index: number): number {
  return Math.floor(index / SIZE);
}

export function colOf(index: number): number {
  return index % SIZE;
}

/** コマを置くマス（黒いマス）。 */
export function isDark(index: number): boolean {
  return (rowOf(index) + colOf(index)) % 2 === 1;
}

export function initialBoard(): Board {
  return Array.from({ length: SIZE * SIZE }, (_, index) => {
    if (!isDark(index)) return null;
    const row = rowOf(index);
    if (row <= 2) return { color: 'white', king: false };
    if (row >= 5) return { color: 'black', king: false };
    return null;
  });
}

export function encode(board: Board): string {
  return board
    .map((piece) => {
      if (!piece) return '.';
      const letter = piece.color === 'black' ? 'b' : 'w';
      return piece.king ? letter.toUpperCase() : letter;
    })
    .join('');
}

export function decode(text: string): Board {
  return Array.from({ length: SIZE * SIZE }, (_, index) => {
    const letter = text[index];
    if (letter === 'b' || letter === 'B') return { color: 'black', king: letter === 'B' };
    if (letter === 'w' || letter === 'W') return { color: 'white', king: letter === 'W' };
    return null;
  });
}

/** 盤の外なら null。 */
function step(index: number, dr: number, dc: number, distance = 1): number | null {
  const row = rowOf(index) + dr * distance;
  const col = colOf(index) + dc * distance;
  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return null;
  return row * SIZE + col;
}

function directions(piece: Piece): [number, number][] {
  const forward = piece.color === 'black' ? -1 : 1;
  const rows = piece.king ? [forward, -forward] : [forward];
  return rows.flatMap((dr) => [
    [dr, -1],
    [dr, 1],
  ]);
}

function crownRow(color: Color): number {
  return color === 'black' ? 0 : SIZE - 1;
}

/** そのコマから、取りきるまで続けた取り方をすべて。 */
function jumps(board: Board, from: number, piece: Piece): Move[] {
  const moves: Move[] = [];
  const walk = (at: number, path: number[], captures: number[]) => {
    let extended = false;
    for (const [dr, dc] of directions(piece)) {
      const over = step(at, dr, dc);
      const land = step(at, dr, dc, 2);
      if (over === null || land === null) continue;
      const victim = board[over];
      if (!victim || victim.color === piece.color || captures.includes(over)) continue;
      // 動かしているコマの元の場所は、もう空いている。
      if (board[land] && land !== from) continue;
      extended = true;
      const nextPath = [...path, land];
      const nextCaptures = [...captures, over];
      if (!piece.king && rowOf(land) === crownRow(piece.color)) {
        moves.push({ path: nextPath, captures: nextCaptures, crowned: true });
      } else {
        walk(land, nextPath, nextCaptures);
      }
    }
    if (!extended && captures.length > 0) moves.push({ path, captures, crowned: false });
  };
  walk(from, [from], []);
  return moves;
}

/** その色が指せる手。取れる手があれば、取る手だけ。 */
export function legalMoves(board: Board, color: Color): Move[] {
  const captures: Move[] = [];
  const simple: Move[] = [];
  board.forEach((piece, from) => {
    if (!piece || piece.color !== color) return;
    captures.push(...jumps(board, from, piece));
    for (const [dr, dc] of directions(piece)) {
      const to = step(from, dr, dc);
      if (to === null || board[to]) continue;
      simple.push({
        path: [from, to],
        captures: [],
        crowned: !piece.king && rowOf(to) === crownRow(color),
      });
    }
  });
  return captures.length > 0 ? captures : simple;
}

export function applyMove(board: Board, move: Move): Board {
  const next = [...board];
  const from = move.path[0]!;
  const to = move.path[move.path.length - 1]!;
  const piece = next[from]!;
  next[from] = null;
  for (const index of move.captures) next[index] = null;
  next[to] = { color: piece.color, king: piece.king || move.crowned };
  return next;
}

export function newGame(black: string, white: string): CheckersState {
  return {
    board: encode(initialBoard()),
    turn: 'black',
    black,
    white,
    status: 'playing',
    winner: null,
    reason: null,
    last: null,
    drawOffer: null,
    quiet: 0,
    ply: 0,
  };
}

export function colorOf(state: CheckersState, userId: string): Color | null {
  if (state.black === userId) return 'black';
  if (state.white === userId) return 'white';
  return null;
}

function samePath(a: number[], b: unknown): boolean {
  return Array.isArray(b) && a.length === b.length && a.every((value, index) => value === b[index]);
}

function finish(state: CheckersState, winner: Color | null, reason: EndReason): CheckersState {
  return { ...state, status: 'over', winner, reason, drawOffer: null };
}

/**
 * 一手を受け付ける。受け付けられないときは null。
 * action: { type: 'move', path } | { type: 'resign' } | { type: 'offer-draw' }
 *       | { type: 'accept-draw' } | { type: 'decline-draw' }
 */
export function reduce(
  state: CheckersState,
  color: Color,
  action: Record<string, unknown>,
): CheckersState | null {
  if (state.status !== 'playing') return null;
  switch (action.type) {
    case 'move': {
      if (state.turn !== color) return null;
      const board = decode(state.board);
      const move = legalMoves(board, color).find((candidate) =>
        samePath(candidate.path, action.path),
      );
      if (!move) return null;
      const mover = board[move.path[0]!]!;
      const next = applyMove(board, move);
      const progress = move.captures.length > 0 || !mover.king;
      const after: CheckersState = {
        ...state,
        board: encode(next),
        turn: opponent(color),
        last: { ...move, color },
        drawOffer: null,
        quiet: progress ? 0 : state.quiet + 1,
        ply: state.ply + 1,
      };
      if (legalMoves(next, opponent(color)).length === 0) return finish(after, color, 'no-moves');
      if (after.quiet >= NO_PROGRESS_LIMIT) return finish(after, null, 'no-progress');
      return after;
    }
    case 'resign':
      return finish(state, opponent(color), 'resign');
    case 'offer-draw':
      if (state.drawOffer) return null;
      return { ...state, drawOffer: color };
    case 'accept-draw':
      if (state.drawOffer !== opponent(color)) return null;
      return finish(state, null, 'agreed');
    case 'decline-draw':
      if (state.drawOffer !== opponent(color)) return null;
      return { ...state, drawOffer: null };
    default:
      return null;
  }
}

/** 遊んでいる人が抜けた。残った方の勝ち。 */
export function forfeit(state: CheckersState, color: Color): CheckersState {
  if (state.status !== 'playing') return state;
  return finish(state, opponent(color), 'left');
}
