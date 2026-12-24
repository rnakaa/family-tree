import { describe, expect, it } from 'vitest';
import { normalizePassphrase, passphraseProblem } from '../src/passphrase.js';

describe('合言葉の形をそろえる', () => {
  const same = (a: string, b: string) =>
    expect(normalizePassphrase(a), `${a} / ${b}`).toBe(normalizePassphrase(b));

  it('空白・全角半角・大文字小文字・見えない文字の違いは、同じとみなす', () => {
    same('  Green Tea  River Lamp ', 'green tea river lamp');
    same('ＧＲＥＥＮ　ＴＥＡ', 'green tea');
    same('みどりの　お茶 川の灯り', 'みどりのお茶川の灯り');
    same('ｶﾞｯｷｭｳ', 'ガッキュウ');
    same('Чёрный Кот', 'черный кот');
    same('green\u200b tea\ufeff', 'green tea');
    // 濁点を分けて送ってくる端末（macOS のファイル名など）。
    same('が'.normalize('NFD'), 'が');
  });

  it('違う言葉は、違うまま', () => {
    expect(normalizePassphrase('かわ')).not.toBe(normalizePassphrase('カワ'));
    expect(normalizePassphrase('green tea')).not.toBe(normalizePassphrase('green sea'));
  });
});

describe('弱い合言葉を断る', () => {
  it('4語以上か、区切りなしで16文字以上（漢字やかなは12文字以上）なら使える', () => {
    for (const good of [
      'green tea river lamp',
      'みどりの お茶 川べり 灯り 小舟',
      '祖母の庭に咲く白い椿と古い井戸',
      'старый сад белая лодка',
      'correcthorsebattery',
    ]) {
      expect(passphraseProblem(good), good).toBeNull();
    }
  });

  it('短いもの・くり返し・数字だけ・並び順は使えない', () => {
    for (const short of [
      '',
      '   ',
      'family',
      'やまだ',
      '祖母の庭に咲く椿',
      'a b c d',
      'green tea river',
    ]) {
      expect(passphraseProblem(short), short).toBe('short');
    }
    for (const simple of [
      'aaaaaaaaaaaaaaaaaaaa',
      'family family family family',
      '1234567890123456',
      'abcdefghijklmnopqrst',
      'あいあいあいあいあいあいあいあい',
    ]) {
      expect(passphraseProblem(simple), simple).toBe('simple');
    }
  });
});
