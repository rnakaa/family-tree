import { chess } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { advance, type DisplayModel, fromState } from './pieces';

const sq = chess.squareIndex;

/** 手を順に指し、見せ方も1手ずつ進める。 */
function replay(moves: string[]): { match: chess.ChessMatch; model: DisplayModel } {
  const match = new chess.ChessMatch('w', 'b');
  let model = fromState(match.view());
  for (const text of moves) {
    const ok = match.act(match.view().turn, {
      type: 'move',
      from: text.slice(0, 2),
      to: text.slice(2, 4),
      ...(text[4] ? { promotion: text[4] } : {}),
    });
    expect(ok, text).toBe(true);
    model = advance(model, match.view(), 1);
  }
  return { match, model };
}

describe('チェスの見せ方', () => {
  it('はじめは盤に32個、横には何もない', () => {
    const model = fromState(new chess.ChessMatch('w', 'b').view());
    expect(model.pieces.filter((piece) => piece.square !== null)).toHaveLength(32);
    expect(model.pieces.filter((piece) => piece.square === null)).toHaveLength(0);
  });

  it('動いた駒は同じ部品のまま、元のマスから動く', () => {
    const start = fromState(new chess.ChessMatch('w', 'b').view());
    const knight = start.pieces.find((piece) => piece.square === sq('g1'))!;
    const { model } = replay(['g1f3']);
    const moved = model.pieces.find((piece) => piece.square === sq('f3'))!;
    expect(moved.id).toBe(knight.id);
    expect(moved.from).toBe(sq('g1'));
  });

  it('キャスリングではルークも動き、取られた駒は横に並ぶ', () => {
    const { model } = replay([
      'e2e4',
      'd7d5',
      'e4d5',
      'g8f6',
      'g1f3',
      'f6d5',
      'f1c4',
      'a7a6',
      'e1g1',
    ]);
    const rook = model.pieces.find((piece) => piece.square === sq('f1'))!;
    expect(rook.type).toBe('r');
    expect(rook.from).toBe(sq('h1'));
    expect(rook.delay).toBeGreaterThan(0);
    const taken = model.pieces.filter((piece) => piece.square === null);
    expect(taken.map((piece) => `${piece.color}-${piece.type}`).sort()).toEqual([
      'black-p',
      'white-p',
    ]);
  });

  it('アンパッサンでは、横のポーンが取られる', () => {
    const { model } = replay(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    const taken = model.pieces.find((piece) => piece.square === null)!;
    expect(taken.from).toBe(sq('d5'));
    expect(taken.color).toBe('black');
  });

  it('昇格したポーンは、選んだ駒に変わる', () => {
    const { model } = replay([
      'h2h4',
      'g7g5',
      'h4g5',
      'h7h6',
      'g5h6',
      'e7e6',
      'h6h7',
      'e6e5',
      'h7g8q',
    ]);
    const queen = model.pieces.find((piece) => piece.square === sq('g8'))!;
    expect(queen.type).toBe('q');
    expect(queen.promoted).toBe(true);
  });
});
