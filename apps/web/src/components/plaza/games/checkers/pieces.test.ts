import { checkers } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { advance, fromState } from './pieces';

const at = (row: number, col: number) => row * 8 + col;

describe('チェッカーの見せ方', () => {
  it('はじめは盤の上に24個、山は空', () => {
    const model = fromState(checkers.newGame('a', 'b'));
    expect(model.pieces.filter((piece) => piece.square !== null)).toHaveLength(24);
    expect(model.pieces.filter((piece) => piece.square === null)).toHaveLength(0);
  });

  it('1手進むと、同じコマがその道を跳んでいく', () => {
    const start = checkers.newGame('a', 'b');
    const model = fromState(start);
    const moved = checkers.reduce(start, 'black', { type: 'move', path: [at(5, 0), at(4, 1)] })!;
    const next = advance(model, moved, 100);
    const mover = next.pieces.find((piece) => piece.square === at(4, 1))!;
    const before = model.pieces.find((piece) => piece.square === at(5, 0))!;
    expect(mover.id).toBe(before.id);
    expect(mover.route).toEqual([at(5, 0), at(4, 1)]);
    expect(mover.movedAt).toBe(100);
  });

  it('取られたコマは盤から外れ、山に積まれる', () => {
    const board = checkers.decode(
      '................................' + '.w......b.......' + '................',
    );
    const state: checkers.CheckersState = {
      ...checkers.newGame('a', 'b'),
      board: checkers.encode(board),
    };
    const model = fromState(state);
    const [move] = checkers.legalMoves(board, 'black');
    const after = checkers.reduce(state, 'black', { type: 'move', path: move!.path })!;
    const next = advance(model, after, 5);
    const victim = next.pieces.find((piece) => piece.color === 'white' && piece.movedAt === 5)!;
    expect(victim.square).toBeNull();
    expect(victim.capturedStep).toBe(0);
    // 最初から取られていた11個の上に積む。
    expect(victim.pile).toBe(11);
  });

  it('何手か飛んだら、盤から作り直す', () => {
    const start = checkers.newGame('a', 'b');
    const model = fromState(start);
    const one = checkers.reduce(start, 'black', { type: 'move', path: [at(5, 0), at(4, 1)] })!;
    const [reply] = checkers.legalMoves(checkers.decode(one.board), 'white');
    const two = checkers.reduce(one, 'white', { type: 'move', path: reply!.path })!;
    const next = advance(model, two, 1);
    expect(next.ply).toBe(2);
    expect(next.pieces.every((piece) => piece.route === null)).toBe(true);
  });
});
