import { describe, expect, it } from 'vitest';
import { rarityOdds } from '../src/games/fishing/sea';
import {
  drawFortune,
  fortuneLuck,
  fortuneMessages,
  fortuneNames,
  fortuneOdds,
  fortunes,
} from '../src/omikuji';
import { seededRandom } from '../src/random';

describe('噴水のおみくじ（#43）', () => {
  it('大吉・中吉・小吉・吉・末吉・凶が出る。出やすさは決めたとおり', () => {
    const random = seededRandom(43);
    const counts = new Map<string, number>();
    const draws = 20_000;
    for (let index = 0; index < draws; index++) {
      const { fortune, message } = drawFortune(random);
      counts.set(fortune, (counts.get(fortune) ?? 0) + 1);
      expect(message).toBeGreaterThanOrEqual(0);
      expect(message).toBeLessThan(fortuneMessages[fortune].length);
    }
    const total = fortunes.reduce((sum, fortune) => sum + fortuneOdds[fortune], 0);
    for (const fortune of fortunes) {
      const share = (counts.get(fortune) ?? 0) / draws;
      expect(share).toBeGreaterThan(fortuneOdds[fortune] / total - 0.02);
      expect(share).toBeLessThan(fortuneOdds[fortune] / total + 0.02);
    }
  });

  it('ひとことは3つの言語で、それぞれ20通り以上。どの言語も空でない', () => {
    for (const language of ['ja', 'en', 'ru'] as const) {
      const messages = fortunes.flatMap((fortune) =>
        fortuneMessages[fortune].map((text) => text[language]),
      );
      expect(messages.length).toBeGreaterThanOrEqual(20);
      expect(new Set(messages).size).toBe(messages.length);
      for (const text of messages) expect(text.trim().length).toBeGreaterThan(0);
      for (const fortune of fortunes) expect(fortuneNames[fortune][language]).toBeTruthy();
    }
  });

  it('おまけは小さい：大吉でも、めずらしい魚が少し出やすくなるくらい', () => {
    const base = rarityOdds(0.5);
    const lucky = rarityOdds(0.5 + fortuneLuck.daikichi);
    expect(lucky.rare - base.rare).toBeGreaterThan(0);
    expect(lucky.rare - base.rare).toBeLessThan(2);
    expect(lucky.legendary - base.legendary).toBeLessThan(0.3);
    expect(fortuneLuck.kyo).toBe(0);
  });
});
