import { describe, expect, it } from 'vitest';
import { BUBBLE_MAX, graphemes, sanitizeBubble } from '../src/bubble';
import { parseClientMessage } from '../src/server';

describe('吹き出し', () => {
  it('前後の空白を取り、空なら消す', () => {
    expect(sanitizeBubble('  こんにちは  ')).toBe('こんにちは');
    expect(sanitizeBubble('   ')).toBeNull();
    expect(sanitizeBubble('')).toBeNull();
  });

  it('改行や制御文字は空白にして、続く空白はまとめる', () => {
    expect(sanitizeBubble('おはよう\n\nみんな\t！')).toBe('おはよう みんな ！');
    expect(sanitizeBubble('a\u0000b\u0007c')).toBe('a b c');
  });

  it('文字の向きを変える記号は取り除く', () => {
    expect(sanitizeBubble('abc\u202Edef')).toBe('abc def');
  });

  it('40字で切る。絵文字の組み合わせは途中で切らない', () => {
    const long = 'あ'.repeat(100);
    expect(graphemes(sanitizeBubble(long)!)).toHaveLength(BUBBLE_MAX);
    const family = '👨‍👩‍👧';
    const text = `${'い'.repeat(BUBBLE_MAX - 1)}${family}${family}`;
    expect(sanitizeBubble(text)!.endsWith(family)).toBe(true);
  });

  it('大きすぎるものは届いた時点で捨てる', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'bubble', text: 'やあ' }))).toEqual({
      t: 'bubble',
      text: 'やあ',
    });
    expect(parseClientMessage(JSON.stringify({ t: 'bubble', text: 'x'.repeat(500) }))).toBeNull();
  });
});
