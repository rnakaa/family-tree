import { describe, expect, it } from 'vitest';
import {
  ageLabel,
  formatDate,
  initialOf,
  lifeSpan,
  listOf,
  nameOf,
  quoted,
  withNote,
} from './display';

const ja = { locale: 'ja' as const, calendar: 'gregorian' as const };
const en = { locale: 'en' as const, calendar: 'gregorian' as const };
const wareki = { locale: 'ja' as const, calendar: 'wareki' as const };

const names = {
  family: '山田',
  given: '太郎',
  familyRomaji: 'Yamada',
  givenRomaji: 'Taro',
  variants: [],
  aliases: [],
  formerFamilyNames: [],
};

describe('表示の組み立て', () => {
  it('言語で姓名の順が変わる', () => {
    expect(nameOf(names, ja)).toBe('山田 太郎');
    expect(nameOf(names, en)).toBe('Taro Yamada');
    expect(nameOf(names, ja, true)).toBe('太郎');
  });

  it('日付は言語と暦に合わせる', () => {
    const date = {
      year: 1932,
      month: 3,
      day: 2,
      qualifier: 'exact' as const,
      calendar: 'gregorian' as const,
    };
    expect(formatDate(date, ja)).toBe('1932年3月2日');
    expect(formatDate(date, wareki)).toBe('昭和7年3月2日');
    expect(formatDate(date, en)).toBe('2 Mar 1932');
  });

  it('ロシア語の月は、日が付くかどうかで形が変わる', () => {
    const ru = { locale: 'ru' as const, calendar: 'gregorian' as const };
    const may = {
      year: 1999,
      month: 5,
      qualifier: 'exact' as const,
      calendar: 'gregorian' as const,
    };
    expect(formatDate(may, ru)).toBe('май 1999');
    expect(formatDate({ ...may, day: 12 }, ru)).toBe('12 мая 1999');
  });

  it('曖昧な日付は「頃」を付ける', () => {
    const date = { year: 1932, qualifier: 'about' as const, calendar: 'gregorian' as const };
    expect(formatDate(date, ja)).toBe('1932年頃');
    expect(formatDate(date, en)).toBe('about 1932');
  });

  it('日本語で書いた日付の原文は、日本語の画面でだけそのまま見せる', () => {
    const date = {
      year: 1932,
      qualifier: 'about' as const,
      calendar: 'wareki' as const,
      text: '昭和七年ごろ',
    };
    expect(formatDate(date, ja)).toBe('昭和七年ごろ');
    expect(formatDate(date, en)).toBe('about 1932');
    expect(formatDate({ ...date, text: 'BET 1930 AND 1934' }, en)).toBe('BET 1930 AND 1934');
  });

  it('読点・かぎ括弧・全角の括弧は、日本語だけ', () => {
    expect(listOf(['a', 'b'], 'ja')).toBe('a、b');
    expect(listOf(['a', 'b'], 'en')).toBe('a, b');
    expect(quoted('きよばあ', 'ja')).toBe('「きよばあ」');
    expect(quoted('Kiyo', 'en')).toBe('“Kiyo”');
    expect(quoted('Киё', 'ru')).toBe('«Киё»');
    expect(withNote('a', 'b', 'ru')).toBe('a (b)');
  });

  it('生没年は存命かどうかで変わる', () => {
    expect(lifeSpan(1932, null, true)).toBe('1932–');
    expect(lifeSpan(1932, 2008, false)).toBe('1932–2008');
    expect(lifeSpan(null, null, true)).toBe('');
  });

  it('享年は「享年」を付ける', () => {
    const birth = {
      year: 1932,
      month: 3,
      day: 2,
      qualifier: 'exact' as const,
      calendar: 'gregorian' as const,
    };
    const death = {
      year: 2008,
      month: 5,
      day: 1,
      qualifier: 'exact' as const,
      calendar: 'gregorian' as const,
    };
    expect(ageLabel(birth, death, false, ja)).toBe('享年76');
    expect(ageLabel(birth, death, false, en)).toBe('died aged 76');
  });

  it('写真がない人は名前の頭文字を出す', () => {
    expect(initialOf(names, 'ja')).toBe('太');
    expect(initialOf(names, 'en')).toBe('T');
    expect(initialOf({ variants: [], aliases: [], formerFamilyNames: [] }, 'ja')).toBe('・');
  });
});
