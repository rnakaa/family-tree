import { describe, expect, it } from 'vitest';
import type { TimelineEvent } from '@/lib/api';
import { filterByLine, inLine } from './model';

function event(id: string, personIds: string[]): TimelineEvent {
  return {
    id,
    kind: 'birth',
    date: { year: 2000, qualifier: 'exact', calendar: 'gregorian' },
    sort: 20000000,
    personIds,
  };
}

// 自分の家系は a・b・c。x と y は結婚などでつながった別の家の人。
const line = new Set(['a', 'b', 'c']);
const events = [
  event('1', ['a']),
  event('2', ['x']),
  event('3', ['b', 'x']),
  event('4', ['y']),
  event('5', []),
];

describe('年表の絞り込み（自分の家系・それ以外）', () => {
  it('家系の人が1人でも関わっていれば、自分の家系の出来事', () => {
    expect(inLine(event('m', ['x', 'c']), line)).toBe(true);
    expect(inLine(event('n', ['x', 'y']), line)).toBe(false);
  });

  it('自分の家系とそれ以外で、もれなく重なりなく分かれる', () => {
    const mine = filterByLine(events, line, 'mine').map((item) => item.id);
    const others = filterByLine(events, line, 'others').map((item) => item.id);
    expect(mine).toEqual(['1', '3']);
    expect(others).toEqual(['2', '4', '5']);
    expect([...mine, ...others].sort()).toEqual(events.map((item) => item.id).sort());
  });

  it('どちらも選んでいない・家系が分からないときは全部', () => {
    expect(filterByLine(events, line, null)).toHaveLength(events.length);
    expect(filterByLine(events, null, 'mine')).toHaveLength(events.length);
  });
});
