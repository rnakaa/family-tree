import { describe, expect, it } from 'vitest';
import {
  boardFromFen,
  ChessMatch,
  legalTargets,
  movableSquares,
  squareIndex,
  squareName,
} from '../src/games/chess';

/** 'e2e4' のような手を順に指す。 */
function play(match: ChessMatch, moves: string[]): void {
  for (const text of moves) {
    const color = match.view().turn;
    const ok = match.act(color, {
      type: 'move',
      from: text.slice(0, 2),
      to: text.slice(2, 4),
      ...(text[4] ? { promotion: text[4] } : {}),
    });
    expect(ok, text).toBe(true);
  }
}

describe('チェスのマス', () => {
  it('a8 が 0、h1 が 63', () => {
    expect(squareIndex('a8')).toBe(0);
    expect(squareIndex('h1')).toBe(63);
    expect(squareName(squareIndex('e4'))).toBe('e4');
  });

  it('はじめの盤は、白が下の2段に並ぶ', () => {
    const board = boardFromFen(new ChessMatch('w', 'b').view().fen);
    expect(board[squareIndex('e1')]).toEqual({ color: 'white', type: 'k' });
    expect(board[squareIndex('d8')]).toEqual({ color: 'black', type: 'q' });
    expect(board.filter(Boolean)).toHaveLength(32);
  });

  it('白から指し、動かせる駒と行けるマスがわかる', () => {
    const { fen, turn } = new ChessMatch('w', 'b').view();
    expect(turn).toBe('white');
    expect(movableSquares(fen)).toHaveLength(10);
    expect(
      legalTargets(fen, squareIndex('e2'))
        .map((target) => squareName(target.to))
        .sort(),
    ).toEqual(['e3', 'e4']);
  });
});

describe('チェスの判定', () => {
  it('ルールに合わない手は断る', () => {
    const match = new ChessMatch('w', 'b');
    // ポーンは3マス進めない。
    expect(match.act('white', { type: 'move', from: 'e2', to: 'e5' })).toBe(false);
    // 相手の番には指せない。
    expect(match.act('black', { type: 'move', from: 'e7', to: 'e5' })).toBe(false);
    // 相手の駒は動かせない。
    expect(match.act('white', { type: 'move', from: 'e7', to: 'e5' })).toBe(false);
    // 形がおかしいものも断る。
    expect(match.act('white', { type: 'move', from: 'z9', to: 'e4' })).toBe(false);
    expect(match.act('white', { type: 'move', from: 'e2' })).toBe(false);
    expect(match.act('white', { type: 'move', from: 'e2', to: 'e4', promotion: 'k' })).toBe(false);
    expect(match.act('white', { type: 'fly' })).toBe(false);
    expect(match.view().ply).toBe(0);
  });

  it('チェックされたままになる手は指せない', () => {
    const match = new ChessMatch('w', 'b', '4k3/8/8/8/8/8/4r3/R3K3 w - - 0 1');
    expect(match.view().check).toBe(true);
    // チェックを放っておく手は指せない。ルークを取れば逃れられる。
    expect(match.act('white', { type: 'move', from: 'a1', to: 'a5' })).toBe(false);
    expect(match.act('white', { type: 'move', from: 'e1', to: 'e2' })).toBe(true);
    expect(match.view().check).toBe(false);
  });

  it('いちばん早いチェックメイト（フールズメイト）で黒の勝ち', () => {
    const match = new ChessMatch('w', 'b');
    play(match, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const state = match.view();
    expect(state.status).toBe('over');
    expect(state.winner).toBe('black');
    expect(state.reason).toBe('checkmate');
    expect(state.history).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
  });

  it('キャスリングでは、ルークも一緒に動く', () => {
    const match = new ChessMatch('w', 'b');
    play(match, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1']);
    const last = match.view().last!;
    expect(last.castle).toEqual({ from: squareIndex('h1'), to: squareIndex('f1') });
    const board = boardFromFen(match.view().fen);
    expect(board[squareIndex('g1')]).toEqual({ color: 'white', type: 'k' });
    expect(board[squareIndex('f1')]).toEqual({ color: 'white', type: 'r' });
  });

  it('アンパッサンでは、横のポーンを取る', () => {
    const match = new ChessMatch('w', 'b');
    play(match, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    const last = match.view().last!;
    expect(last.captured).toBe('p');
    expect(last.capturedAt).toBe(squareIndex('d5'));
    expect(boardFromFen(match.view().fen)[squareIndex('d5')]).toBeNull();
  });

  it('昇格は、駒を選ばないと指せない。選んだ駒になる', () => {
    const fen = '7k/P7/8/8/8/8/8/K7 w - - 0 1';
    expect(legalTargets(fen, squareIndex('a7'))).toEqual([
      { to: squareIndex('a8'), capture: false, promotion: true },
    ]);
    const match = new ChessMatch('w', 'b', fen);
    expect(match.act('white', { type: 'move', from: 'a7', to: 'a8' })).toBe(false);
    expect(match.act('white', { type: 'move', from: 'a7', to: 'a8', promotion: 'n' })).toBe(true);
    expect(match.view().last?.promotion).toBe('n');
    expect(boardFromFen(match.view().fen)[squareIndex('a8')]).toEqual({
      color: 'white',
      type: 'n',
    });
  });

  it('ステイルメイトは引き分け', () => {
    const match = new ChessMatch('w', 'b', 'k7/8/2Q5/8/8/8/8/7K w - - 0 1');
    play(match, ['c6c7']);
    expect(match.view().status).toBe('over');
    expect(match.view().winner).toBeNull();
    expect(match.view().reason).toBe('stalemate');
  });

  it('同じ局面が3回くり返されたら引き分け（千日手）', () => {
    const match = new ChessMatch('w', 'b');
    play(match, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
    expect(match.view().reason).toBe('repetition');
    expect(match.view().winner).toBeNull();
  });

  it('キング同士だけになったら引き分け', () => {
    const match = new ChessMatch('w', 'b', 'k7/8/8/8/8/8/1q6/K7 w - - 0 1');
    play(match, ['a1b2']);
    expect(match.view().reason).toBe('insufficient');
  });

  it('投了・引き分けの申し出・途中で抜けたとき', () => {
    const resigned = new ChessMatch('w', 'b');
    expect(resigned.act('white', { type: 'resign' })).toBe(true);
    expect(resigned.view().winner).toBe('black');
    // 終わったあとは何も受け付けない。
    expect(resigned.act('black', { type: 'move', from: 'e7', to: 'e5' })).toBe(false);

    const draw = new ChessMatch('w', 'b');
    expect(draw.act('black', { type: 'offer-draw' })).toBe(true);
    expect(draw.act('black', { type: 'accept-draw' })).toBe(false);
    expect(draw.act('white', { type: 'accept-draw' })).toBe(true);
    expect(draw.view().reason).toBe('agreed');

    const left = new ChessMatch('w', 'b');
    left.forfeit('black');
    expect(left.view().winner).toBe('white');
    expect(left.view().reason).toBe('left');
  });
});
