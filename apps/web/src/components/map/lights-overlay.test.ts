import { describe, expect, it } from 'vitest';
import { shortName } from './lights-overlay';

describe('地図に灯りの粒で出す地名', () => {
  it('「都道府県 市区町村」は、市区町村だけにする', () => {
    expect(shortName('東京都 世田谷区')).toBe('世田谷区');
    expect(shortName('京都府 京都市')).toBe('京都市');
    expect(shortName('ハワイ州 ホノルル')).toBe('ホノルル');
  });

  it('それ以外の名前は、そのまま出す', () => {
    expect(shortName('ロサンゼルス')).toBe('ロサンゼルス');
    expect(shortName('New York')).toBe('New York');
    expect(shortName('東京都')).toBe('東京都');
  });
});
