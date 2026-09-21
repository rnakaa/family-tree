import { describe, expect, it } from 'vitest';
import {
  type AmbiguousDate,
  ambiguousDateSchema,
  calcAge,
  dateSortKey,
  estimateDate,
  fromGedcomDate,
  toGedcomDate,
  toWareki,
  warekiToGregorianYear,
} from '../src/date.js';

const d = (init: Partial<AmbiguousDate> & { year: number }): AmbiguousDate => ({
  qualifier: 'exact',
  calendar: 'gregorian',
  ...init,
});

describe('曖昧な日付', () => {
  it('年だけ・年月だけでも受け付ける', () => {
    expect(ambiguousDateSchema.parse({ year: 1932 }).qualifier).toBe('exact');
    expect(ambiguousDateSchema.parse({ year: 1932, month: 3 }).month).toBe(3);
  });

  it('月がないのに日があるものは弾く', () => {
    expect(ambiguousDateSchema.safeParse({ year: 1932, day: 3 }).success).toBe(false);
  });

  it('存在しない日付は弾く', () => {
    expect(ambiguousDateSchema.safeParse({ year: 2025, month: 2, day: 30 }).success).toBe(false);
    expect(ambiguousDateSchema.safeParse({ year: 2024, month: 2, day: 29 }).success).toBe(true);
  });

  it('並べ替えキーは年→月→日の順になる', () => {
    expect(dateSortKey(d({ year: 1932 }))).toBeLessThan(dateSortKey(d({ year: 1932, month: 1 })));
    expect(dateSortKey(d({ year: 1932, month: 3, day: 2 }))).toBe(19320302);
    expect(dateSortKey(null)).toBe(Number.POSITIVE_INFINITY);
  });

  it('推定日は月日が不明なら年の真ん中に寄せる', () => {
    expect(estimateDate(d({ year: 1932 }))?.toISOString()).toBe('1932-07-01T00:00:00.000Z');
    expect(estimateDate(d({ year: 1932, month: 3 }))?.toISOString()).toBe(
      '1932-03-15T00:00:00.000Z',
    );
  });
});

describe('和暦', () => {
  it('改元日をまたいで正しく変換する', () => {
    expect(toWareki(d({ year: 2019, month: 4, day: 30 }))?.era.name).toBe('平成');
    expect(toWareki(d({ year: 2019, month: 5, day: 1 }))?.era.name).toBe('令和');
    expect(toWareki(d({ year: 1926, month: 12, day: 24 }))?.era.name).toBe('大正');
    expect(toWareki(d({ year: 1932 }))).toEqual({
      era: expect.objectContaining({ name: '昭和' }),
      year: 7,
    });
  });

  it('明治より前は和暦にしない', () => {
    expect(toWareki(d({ year: 1850 }))).toBeNull();
  });

  it('和暦から西暦へ戻せる', () => {
    expect(warekiToGregorianYear('昭和', 7)).toBe(1932);
    expect(warekiToGregorianYear('令和', 1)).toBe(2019);
    expect(warekiToGregorianYear('存在しない元号', 1)).toBeNull();
  });
});

describe('年齢と享年', () => {
  it('誕生日前なら1つ引く', () => {
    expect(
      calcAge(d({ year: 2000, month: 6, day: 10 }), d({ year: 2026, month: 6, day: 9 })),
    ).toEqual({
      years: 25,
      approximate: false,
    });
    expect(
      calcAge(d({ year: 2000, month: 6, day: 10 }), d({ year: 2026, month: 6, day: 10 })),
    ).toEqual({
      years: 26,
      approximate: false,
    });
  });

  it('曖昧な日付では概算であることを示す', () => {
    expect(calcAge(d({ year: 1932 }), d({ year: 2000, month: 1, day: 1 }))?.approximate).toBe(true);
  });
});

describe('GEDCOMの日付', () => {
  it('書き出しと読み込みで往復できる', () => {
    const cases: AmbiguousDate[] = [
      d({ year: 1932 }),
      d({ year: 1932, month: 3 }),
      d({ year: 1932, month: 3, day: 2 }),
      d({ year: 1932, qualifier: 'about' }),
      d({ year: 1940, month: 3, day: 3, qualifier: 'before' }),
      d({ year: 1940, qualifier: 'after' }),
    ];
    for (const value of cases) {
      expect(fromGedcomDate(toGedcomDate(value))).toEqual(value);
    }
  });

  it('よくある書式を読める', () => {
    expect(toGedcomDate(d({ year: 1932, month: 3, day: 2 }))).toBe('2 MAR 1932');
    expect(toGedcomDate(d({ year: 1932, qualifier: 'about' }))).toBe('ABT 1932');
    expect(fromGedcomDate('BET 1930 AND 1935')?.qualifier).toBe('about');
    expect(fromGedcomDate('BET 1930 AND 1935')?.year).toBe(1930);
    expect(fromGedcomDate('  ')).toBeNull();
    expect(fromGedcomDate('UNKNOWN')).toBeNull();
  });
});
