import { describe, expect, it } from 'vitest';
import {
  type Board,
  type CheckersState,
  decode,
  encode,
  forfeit,
  initialBoard,
  legalMoves,
  NO_PROGRESS_LIMIT,
  newGame,
  reduce,
} from '../src/games/checkers';

/** 図から盤を作る。1行8文字、上が0段目（白の陣地）。 */
function board(picture: string): Board {
  const text = picture.replace(/\s+/g, '');
  expect(text).toHaveLength(64);
  return decode(text);
}

/** 段と列からマスの番号。 */
const at = (row: number, col: number) => row * 8 + col;

function game(picture: string, turn: CheckersState['turn'] = 'black'): CheckersState {
  return { ...newGame('kuro', 'shiro'), board: encode(board(picture)), turn };
}

const paths = (b: Board, color: 'black' | 'white') =>
  legalMoves(b, color)
    .map((move) => move.path.join('-'))
    .sort();

describe('チェッカーのルール', () => {
  it('はじめは黒白12個ずつで、黒の先手は7通り', () => {
    const start = initialBoard();
    expect(start.filter((piece) => piece?.color === 'black')).toHaveLength(12);
    expect(start.filter((piece) => piece?.color === 'white')).toHaveLength(12);
    expect(legalMoves(start, 'black')).toHaveLength(7);
    expect(newGame('a', 'b').turn).toBe('black');
  });

  it('取れるときは、取る手しか選べない', () => {
    const b = board(`
      ........
      ........
      ........
      ........
      ...w....
      ..b.....
      ........
      ......b.
    `);
    expect(paths(b, 'black')).toEqual([`${at(5, 2)}-${at(3, 4)}`]);
  });

  it('続けて取れるなら、取りきるまでが一手', () => {
    const b = board(`
      ........
      ........
      ...w....
      ........
      .w......
      b.......
      ........
      ........
    `);
    const moves = legalMoves(b, 'black');
    expect(moves).toHaveLength(1);
    expect(moves[0]!.path).toEqual([at(5, 0), at(3, 2), at(1, 4)]);
    expect(moves[0]!.captures).toEqual([at(4, 1), at(2, 3)]);

    // 途中で止めることはできない。
    const state = game(`
      ........
      ........
      ...w....
      ........
      .w......
      b.......
      ........
      ........
    `);
    expect(reduce(state, 'black', { type: 'move', path: [at(5, 0), at(3, 2)] })).toBeNull();
    const after = reduce(state, 'black', {
      type: 'move',
      path: [at(5, 0), at(3, 2), at(1, 4)],
    })!;
    const next = decode(after.board);
    expect(next[at(4, 1)]).toBeNull();
    expect(next[at(2, 3)]).toBeNull();
    expect(next[at(1, 4)]).toEqual({ color: 'black', king: false });
  });

  it('ふつうのコマは後ろ向きには進めず、取れもしない', () => {
    const b = board(`
      ........
      ........
      ........
      ..b.....
      ...w....
      ........
      ........
      ........
    `);
    expect(paths(b, 'black')).toEqual([`${at(3, 2)}-${at(2, 1)}`, `${at(3, 2)}-${at(2, 3)}`]);
  });

  it('向こう端に着くと王になり、後ろへも進める', () => {
    const state = game(`
      ........
      ..b.....
      ........
      ........
      ........
      ........
      ........
      .w......
    `);
    const after = reduce(state, 'black', { type: 'move', path: [at(1, 2), at(0, 1)] })!;
    expect(after.last?.crowned).toBe(true);
    const next = decode(after.board);
    expect(next[at(0, 1)]).toEqual({ color: 'black', king: true });
    expect(paths(next, 'black')).toEqual(
      [`${at(0, 1)}-${at(1, 0)}`, `${at(0, 1)}-${at(1, 2)}`].sort(),
    );
  });

  it('王は後ろ向きにも続けて取れる', () => {
    const b = board(`
      ........
      ........
      ........
      ..B.....
      ...w....
      ........
      ...w....
      ........
    `);
    const moves = legalMoves(b, 'black');
    expect(moves.map((move) => move.path)).toEqual([[at(3, 2), at(5, 4), at(7, 2)]]);
  });

  it('取っている途中で王になったら、その手はそこで終わる', () => {
    const b = board(`
      ........
      ..w.w...
      .b......
      ........
      ........
      ........
      ........
      ........
    `);
    const moves = legalMoves(b, 'black');
    expect(moves).toHaveLength(1);
    expect(moves[0]!.path).toEqual([at(2, 1), at(0, 3)]);
    expect(moves[0]!.crowned).toBe(true);
  });

  it('相手のコマをすべて取ったら勝ち', () => {
    const state = game(`
      ........
      ........
      ........
      ........
      ...w....
      ..b.....
      ........
      ........
    `);
    const after = reduce(state, 'black', { type: 'move', path: [at(5, 2), at(3, 4)] })!;
    expect(after.status).toBe('over');
    expect(after.winner).toBe('black');
    expect(after.reason).toBe('no-moves');
  });

  it('動かせる手がなくなった方の負け', () => {
    // 白は隅で黒にふさがれていて、黒が別のコマを動かすと、白は指せる手がない。
    const state = game(`
      ........
      ........
      ........
      ........
      ........
      ........
      w.......
      .b...b..
    `);
    const after = reduce(state, 'black', { type: 'move', path: [at(7, 5), at(6, 4)] })!;
    expect(legalMoves(decode(after.board), 'white')).toHaveLength(0);
    expect(after.status).toBe('over');
    expect(after.winner).toBe('black');
    expect(after.reason).toBe('no-moves');
  });

  it('自分の番でなければ指せない', () => {
    const state = newGame('kuro', 'shiro');
    const [move] = legalMoves(decode(state.board), 'white');
    expect(reduce(state, 'white', { type: 'move', path: move!.path })).toBeNull();
    expect(reduce(state, 'black', { type: 'move', path: 'oops' })).toBeNull();
    expect(reduce(state, 'black', { type: 'fly' })).toBeNull();
  });

  it('投了すると相手の勝ち。抜けたときも同じ', () => {
    const resigned = reduce(newGame('kuro', 'shiro'), 'white', { type: 'resign' })!;
    expect(resigned.winner).toBe('black');
    expect(resigned.reason).toBe('resign');
    const left = forfeit(newGame('kuro', 'shiro'), 'black');
    expect(left.winner).toBe('white');
    expect(left.reason).toBe('left');
    // 終わったあとは何も受け付けない。
    expect(reduce(left, 'white', { type: 'resign' })).toBeNull();
    expect(forfeit(left, 'white')).toBe(left);
  });

  it('引き分けは申し出て、相手が受けたら成立する', () => {
    const offered = reduce(newGame('kuro', 'shiro'), 'black', { type: 'offer-draw' })!;
    expect(offered.drawOffer).toBe('black');
    // 自分の申し出は自分では受けられない。
    expect(reduce(offered, 'black', { type: 'accept-draw' })).toBeNull();
    const declined = reduce(offered, 'white', { type: 'decline-draw' })!;
    expect(declined.drawOffer).toBeNull();
    const agreed = reduce(offered, 'white', { type: 'accept-draw' })!;
    expect(agreed.status).toBe('over');
    expect(agreed.winner).toBeNull();
    expect(agreed.reason).toBe('agreed');
  });

  it('申し出に答えずに指したら、申し出は取り下げになる', () => {
    const offered = reduce(newGame('kuro', 'shiro'), 'white', { type: 'offer-draw' })!;
    const [move] = legalMoves(decode(offered.board), 'black');
    const moved = reduce(offered, 'black', { type: 'move', path: move!.path })!;
    expect(moved.drawOffer).toBeNull();
  });

  it('王だけで行ったり来たりが続くと引き分け', () => {
    let state = game(`
      .B......
      ........
      ........
      ........
      ........
      ........
      ........
      ......W.
    `);
    const shuffle: Record<'black' | 'white', number[][]> = {
      black: [
        [at(0, 1), at(1, 0)],
        [at(1, 0), at(0, 1)],
      ],
      white: [
        [at(7, 6), at(6, 7)],
        [at(6, 7), at(7, 6)],
      ],
    };
    for (let ply = 0; ply < NO_PROGRESS_LIMIT; ply++) {
      const color = state.turn;
      const path = shuffle[color][Math.floor(ply / 2) % 2]!;
      state = reduce(state, color, { type: 'move', path })!;
    }
    expect(state.status).toBe('over');
    expect(state.winner).toBeNull();
    expect(state.reason).toBe('no-progress');
  });
});
