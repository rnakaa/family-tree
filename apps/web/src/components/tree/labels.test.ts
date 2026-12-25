import { describe, expect, it } from 'vitest';
import { labelBottom, lineCount } from './labels';

describe('名前の下端', () => {
  it('日本語はどこでも、ほかの言葉は空白で折り返す', () => {
    expect(lineCount('中村 清吉', 7.2)).toBe(1);
    expect(lineCount('石田 源次郎', 5.4)).toBe(1);
    expect(lineCount('勅使河原 源左衛門', 7.2)).toBe(2);
    expect(lineCount('Александр Константинопольский', 7.2)).toBeGreaterThanOrEqual(3);
    expect(lineCount('Мещерский-Щербатов', 7.2)).toBeGreaterThan(1);
    expect(lineCount('Накамура', 5.4)).toBe(1);
    expect(lineCount('', 7.2)).toBe(1);
  });

  it('行と生没年が増えるほど下がる', () => {
    const short = labelBottom('中村 清吉', '');
    const dated = labelBottom('中村 清吉', '1900–1970');
    expect(dated.near).toBeGreaterThan(short.near);
    expect(dated.far).toBe(short.far);
    expect(labelBottom('勅使河原 源左衛門', '1900–1970').near).toBeGreaterThan(dated.near);
    expect(labelBottom('中村 清吉', '', 1.125).near).toBeGreaterThan(short.near);
  });
});
