import { describe, expect, it } from 'vitest';
import {
  type BirthdayCandidate,
  birthdaysOn,
  decorFor,
  isNewYear,
  parseDecorDate,
  seasonOf,
} from '../src/decor';

const person = (overrides: Partial<BirthdayCandidate>): BirthdayCandidate => ({
  personId: 'p',
  name: 'はなこ',
  userId: null,
  birthDate: { month: 4, day: 5 },
  isLiving: true,
  deathDate: null,
  ...overrides,
});

describe('季節', () => {
  it('3〜5月は春、6〜8月は夏、9〜11月は秋、12〜2月は冬', () => {
    expect([1, 2, 3, 5, 6, 8, 9, 11, 12].map(seasonOf)).toEqual([
      'winter',
      'winter',
      'spring',
      'spring',
      'summer',
      'summer',
      'autumn',
      'autumn',
      'winter',
    ]);
  });

  it('お正月は1月1〜3日', () => {
    expect(isNewYear(1, 1)).toBe(true);
    expect(isNewYear(1, 3)).toBe(true);
    expect(isNewYear(1, 4)).toBe(false);
    expect(isNewYear(12, 31)).toBe(false);
  });

  it('日付の境目は日本時間で決める', () => {
    // 日本時間の 2月28日 23:30 はまだ冬、3月1日 0:30 から春。
    expect(decorFor(new Date('2026-02-28T14:30:00Z'), []).season).toBe('winter');
    expect(decorFor(new Date('2026-02-28T15:30:00Z'), [])).toMatchObject({
      date: '2026-03-01',
      season: 'spring',
    });
  });

  it('夕方からは、ほたるの出る時間', () => {
    expect(decorFor(new Date('2026-07-01T03:00:00Z'), []).evening).toBe(false);
    expect(decorFor(new Date('2026-07-01T09:00:00Z'), []).evening).toBe(true);
  });
});

describe('誕生日', () => {
  const today = { year: 2026, month: 4, day: 5 };

  it('その日が誕生日の、生きている人だけを祝う', () => {
    const list = birthdaysOn(
      [
        person({ personId: 'living', name: 'いきている', userId: 'u1' }),
        person({ personId: 'passed', name: 'なくなった', isLiving: false }),
        person({ personId: 'died', name: '没年あり', deathDate: { year: 2020 } }),
        person({ personId: 'other', name: 'ちがう日', birthDate: { month: 4, day: 6 } }),
        person({ personId: 'unknown', name: '日が不明', birthDate: { month: 4 } }),
        person({ personId: 'none', name: '生年月日なし', birthDate: null }),
      ],
      today,
    );
    expect(list).toEqual([{ personId: 'living', name: 'いきている', userId: 'u1' }]);
  });

  it('2月29日生まれは、うるう年でない年は2月28日に祝う', () => {
    const leapling = [person({ birthDate: { month: 2, day: 29 } })];
    expect(birthdaysOn(leapling, { year: 2026, month: 2, day: 28 })).toHaveLength(1);
    expect(birthdaysOn(leapling, { year: 2028, month: 2, day: 28 })).toHaveLength(0);
    expect(birthdaysOn(leapling, { year: 2028, month: 2, day: 29 })).toHaveLength(1);
  });
});

describe('開発用の日付の切り替え', () => {
  it('YYYY-MM-DD を日本時間のその日にする', () => {
    const date = parseDecorDate('2026-04-05')!;
    expect(decorFor(date, []).date).toBe('2026-04-05');
    expect(decorFor(parseDecorDate('2026-08-10T19')!, []).evening).toBe(true);
    expect(parseDecorDate('2026-02-30')).toBeNull();
    expect(parseDecorDate('someday')).toBeNull();
  });

  it('分と秒まで決められる（花火のカウントダウンを試す、#40）', () => {
    expect(parseDecorDate('2026-12-31T23:59:50')?.toISOString()).toBe('2026-12-31T14:59:50.000Z');
    expect(parseDecorDate('2026-12-31T23:59')?.toISOString()).toBe('2026-12-31T14:59:00.000Z');
    expect(parseDecorDate('2026-12-31T23:60')).toBeNull();
    expect(parseDecorDate('2026-12-31T23:59:61')).toBeNull();
    expect(parseDecorDate('2026-12-31T23:5')).toBeNull();
  });
});
