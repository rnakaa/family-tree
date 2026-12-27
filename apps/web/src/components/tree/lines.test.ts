import type { MarriageEdge } from '@family-tree/tree-layout';
import { describe, expect, it } from 'vitest';
import { divorceMarks, marriagePath, samePersonPath } from './lines';

const couple = (init: Partial<MarriageEdge> = {}): MarriageEdge => ({
  id: 'm',
  unionId: 'u',
  aNodeId: 'a',
  bNodeId: 'b',
  x1: 0,
  x2: 600,
  y: 100,
  type: 'marriage',
  drop: 0,
  duplicate: false,
  over: null,
  hops: [],
  ...init,
});

describe('夫婦の線', () => {
  it('ふつうは、丸の縁から縁までまっすぐ引く', () => {
    expect(marriagePath(couple(), 34)).toBe('M 34 100 L 566 100');
  });

  it('間に人が入るときは、その区間だけ持ち上げる', () => {
    const over = { left: 200, right: 400, y: 50 };
    const path = marriagePath(couple({ over }), 34);
    expect(path).toMatch(/^M 34 100 L 184 100 /);
    expect(path).toContain('L 384 50');
    expect(path).toMatch(/ L 566 100$/);
    // 離婚の印も、持ち上げた線の上に付ける。
    for (const mark of divorceMarks(couple({ over }))) expect((mark.y1 + mark.y2) / 2).toBe(50);
  });

  it('上から下りてくる線は、小さな半円でまたぐ', () => {
    expect(marriagePath(couple({ hops: [300] }), 34)).toContain('A 4 4 0 0 1 304 100');
  });
});

it('同じ人を結ぶ線は、どちら向きでも、丸の肩から肩へ渡る', () => {
  const link = { id: 's', personId: 'p', ghostNodeId: 'p#2', primaryNodeId: 'p', y: 20 };
  expect(samePersonPath({ ...link, x1: 0, y1: 60, x2: 500, y2: 60 })).toBe(
    'M 0 60 Q 0 20 30 20 L 470 20 Q 500 20 500 60',
  );
  expect(samePersonPath({ ...link, x1: 500, y1: 60, x2: 0, y2: 60 })).toBe(
    'M 500 60 Q 500 20 470 20 L 30 20 Q 0 20 0 60',
  );
});
