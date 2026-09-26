import { describe, expect, it } from 'vitest';
import {
  boardGameReward,
  capped,
  DAILY_GAME_CAP,
  duplicateRefund,
  pickPrize,
  priceIn,
  prizeOdds,
  stampReward,
  trolleyReward,
  wearPrice,
  wearPriceRange,
} from '../src/economy.js';
import { seededRandom } from '../src/random.js';
import { wearItems } from '../src/wardrobe.js';

describe('コインの決めごと（#21）', () => {
  it('1日の上限を超えるぶんは削る', () => {
    expect(capped(40, 0)).toBe(40);
    expect(capped(40, 180)).toBe(20);
    expect(capped(40, DAILY_GAME_CAP)).toBe(0);
    expect(capped(40, 250)).toBe(0);
  });

  it('すぐ終わった対局には報酬を出さない', () => {
    expect(boardGameReward('chess', 'win', 9)).toBe(0);
    expect(boardGameReward('chess', 'win', 10)).toBe(40);
    expect(boardGameReward('checkers', 'loss', 8)).toBe(8);
  });

  it('トロッコは全問正解でいちばん多くて25', () => {
    expect(trolleyReward(0, 5)).toBe(0);
    expect(trolleyReward(4, 5)).toBe(12);
    expect(trolleyReward(5, 5)).toBe(25);
    expect(trolleyReward(9, 5)).toBe(25);
  });

  it('スタンプは7個目ごとに、おまけが付く', () => {
    expect(stampReward(1)).toBe(20);
    expect(stampReward(7)).toBe(70);
    expect(stampReward(14)).toBe(70);
    expect(stampReward(8)).toBe(20);
  });

  it('服の値段は範囲の中で、いつも同じ。エピックは売らない', () => {
    for (const item of wearItems) {
      // エピックは売らないので、値段の範囲もない。
      if (item.rarity === 'epic') continue;
      const price = wearPrice(item.rarity, item.id);
      const [low, high] = wearPriceRange[item.rarity];
      expect(price).toBeGreaterThanOrEqual(low);
      expect(price).toBeLessThanOrEqual(high);
      expect(price! % 10).toBe(0);
      expect(wearPrice(item.rarity, item.id)).toBe(price);
    }
    expect(wearPrice('epic', 'anything')).toBeNull();
    expect(priceIn([100, 100], 'x')).toBe(100);
  });

  it('持っている品が出たら、値段の2割のコインに替える', () => {
    expect(duplicateRefund(1500)).toBe(300);
    expect(duplicateRefund(155)).toBe(31);
  });

  it('景品の当たり方は、たたき台の割合に近い', () => {
    const random = seededRandom(7);
    const counts = new Map<string, number>();
    const draws = 20_000;
    for (let i = 0; i < draws; i++) {
      const kind = pickPrize(random);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    const total = prizeOdds.reduce((sum, entry) => sum + entry.weight, 0);
    for (const entry of prizeOdds) {
      const share = (counts.get(entry.kind) ?? 0) / draws;
      expect(Math.abs(share - entry.weight / total)).toBeLessThan(0.01);
    }
  });
});
