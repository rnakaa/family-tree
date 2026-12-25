import { describe, expect, it } from 'vitest';
import {
  matchesName,
  nameCloseness,
  similarPeople,
  soundOf,
  splitName,
} from '../src/name-match.js';

describe('アカウントの名前を、姓と名に分ける', () => {
  it('漢字は姓が先、ロシア語や英語は姓があと。分けられなければ名に入れる', () => {
    expect(splitName('山田　花子')).toEqual({ family: '山田', given: '花子' });
    expect(splitName(' Наталья Иванова ')).toEqual({ family: 'Иванова', given: 'Наталья' });
    expect(splitName('Анна Петровна Иванова')).toEqual({
      family: 'Иванова',
      given: 'Анна Петровна',
    });
    expect(splitName('花子')).toEqual({ family: '', given: '花子' });
    expect(splitName(null)).toEqual({ family: '', given: '' });
  });
});

describe('よく似た名前', () => {
  const natalya = { family: 'イワノワ', given: 'ナタリヤ' };
  it('かな・キリル文字・ローマ字を、同じ音にそろえる', () => {
    expect(soundOf('ナタリヤ')).toBe(soundOf('Наталья'));
    expect(soundOf('Natalia')).toBe(soundOf('Наталья'));
    expect(nameCloseness({ family: 'Иванова', given: 'Наталья' }, natalya)).toBe(3);
    expect(nameCloseness({ family: 'Ivanova', given: 'Natalia' }, natalya)).toBe(3);
    expect(
      nameCloseness(
        { family: 'Sato', given: 'Kyoko' },
        { family: '佐藤', familyKana: 'さとう', given: '京子', givenKana: 'きょうこ' },
      ),
    ).toBe(3);
  });
  it('姓と名が逆でも、つなげて書いても見つける', () => {
    const hanako = { family: '山田', given: '花子' };
    expect(nameCloseness({ family: '花子', given: '山田' }, hanako)).toBe(3);
    expect(nameCloseness({ given: '山田花子' }, hanako)).toBe(3);
    expect(nameCloseness({ given: '花子' }, hanako)).toBe(2);
    // 結婚で姓が変わった人。
    expect(nameCloseness({ family: '鈴木', given: '花子' }, hanako)).toBe(1);
  });
  it('姓だけ同じ人や、短くて1文字ちがう名前は、別の人とみる', () => {
    expect(nameCloseness({ given: '山田' }, { family: '山田', given: '花子' })).toBe(0);
    expect(
      nameCloseness({ family: '山田', given: '太郎' }, { family: '山田', given: '花子' }),
    ).toBe(0);
    expect(
      nameCloseness(
        { family: 'Naka', given: 'Yuko' },
        { familyRomaji: 'Naka', givenRomaji: 'Yuki' },
      ),
    ).toBe(0);
    expect(nameCloseness({}, natalya)).toBe(0);
  });
  it('近い順に並べる', () => {
    const people = [
      { id: 1, family: '鈴木', given: '花子' },
      { id: 2, family: '山田', given: '太郎' },
      { id: 3, family: '山田', given: '花子' },
    ];
    expect(similarPeople({ family: '山田', given: '花子' }, people).map((p) => p.id)).toEqual([
      3, 1,
    ]);
  });
  it('名前の一部で探せる', () => {
    expect(matchesName('たろ', { given: '太郎', givenKana: 'たろう' })).toBe(true);
    expect(matchesName('Натал', natalya)).toBe(true);
    expect(matchesName('山田花', { family: '山田', given: '花子' })).toBe(true);
    expect(matchesName('次郎', natalya)).toBe(false);
  });
});
