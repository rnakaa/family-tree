import { describe, expect, it } from 'vitest';
import { catalogItem, priceOf } from '../src/catalog/index.js';
import {
  boardGameReward,
  capped,
  DAILY_GAME_CAP,
  defaultEconomyConfig,
  duplicateRefund,
  pickPrize,
  priceIn,
  prizeOdds,
  scaledPrice,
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
    // 10問の回でも、いちばん多くて25のまま（問題が増えたぶん、1問の重みが半分になる）。
    expect(trolleyReward(10, 10)).toBe(25);
    expect(trolleyReward(9, 10)).toBe(13);
    expect(trolleyReward(1, 10)).toBe(1);
    expect(trolleyReward(0, 10)).toBe(0);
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

describe('オーナーが変えられる数（#30）', () => {
  it('既定の値は、決めごとの値と同じ', () => {
    expect(stampReward(1, defaultEconomyConfig)).toBe(stampReward(1));
    expect(boardGameReward('chess', 'win', 30, defaultEconomyConfig)).toBe(40);
    expect(trolleyReward(5, 5, defaultEconomyConfig)).toBe(25);
    expect(defaultEconomyConfig.caps.dailyGame).toBe(DAILY_GAME_CAP);
  });

  it('変えた報酬で数える。すぐ終わった対局は、報酬を上げても0', () => {
    const config = structuredClone(defaultEconomyConfig);
    config.board.chess.win = 70;
    config.trolley.perCorrect = 4;
    config.trolley.allCorrectBonus = 0;
    config.dailyStamp.coins = 7;
    config.dailyStamp.bonus = 20;
    expect(boardGameReward('chess', 'win', 30, config)).toBe(70);
    expect(boardGameReward('chess', 'win', 3, config)).toBe(0);
    expect(trolleyReward(5, 5, config)).toBe(20);
    expect(stampReward(1, config)).toBe(7);
    expect(stampReward(7, config)).toBe(27);
  });

  it('値段の倍率は10コイン単位で丸め、いちばん安くて10', () => {
    expect(scaledPrice(150, 100)).toBe(150);
    expect(scaledPrice(150, 150)).toBe(230);
    expect(scaledPrice(20, 25)).toBe(10);
    const tulip = catalogItem('seed-tulip')!;
    const config = structuredClone(defaultEconomyConfig);
    config.priceScale.seed = 200;
    expect(priceOf(tulip, config)).toBe(tulip.price! * 2);
    // 服の倍率は、花の種には効かない。
    config.priceScale.seed = 100;
    config.priceScale.wear = 300;
    expect(priceOf(tulip, config)).toBe(tulip.price);
    // 売らない品は、倍率をかけても売らない。
    expect(priceOf(catalogItem('crown-gold')!, config)).toBeNull();
  });
});
