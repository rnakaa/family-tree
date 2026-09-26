import { describe, expect, it } from 'vitest';
import {
  achievementById,
  achievementCategories,
  achievements,
  achievementTiers,
  goalOf,
  nextStep,
  reachedTiers,
  statKinds,
  tierCoins,
  titleOf,
} from '../src/achievements';
import { portals } from '../src/world';

const texts = (text: { ja: string; en: string; ru: string }) => [text.ja, text.en, text.ru];

describe('実績の表（#29）', () => {
  it('id はかぶらず、分類と数える物は決まったもの', () => {
    const ids = achievements.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of achievements) {
      expect(entry.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(achievementCategories).toContain(entry.category);
      expect(Object.keys(statKinds)).toContain(entry.stat);
    }
    // 依頼の案を、まず全部入れる。
    expect(achievements.length).toBeGreaterThanOrEqual(60);
  });

  it('名前・説明・称号は3つの言語で持つ', () => {
    for (const entry of achievements) {
      for (const text of [...texts(entry.name), ...texts(entry.description)]) {
        expect(text.trim().length).toBeGreaterThan(0);
      }
      for (const step of entry.steps) {
        if (step.title) for (const text of texts(step.title)) expect(text.trim()).not.toBe('');
      }
    }
  });

  it('段階は銅・銀・金・虹の順に並び、数の目標は大きくなっていく', () => {
    for (const entry of achievements) {
      expect(entry.steps.length).toBeGreaterThan(0);
      const order = entry.steps.map((step) => achievementTiers.indexOf(step.tier));
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(new Set(order).size).toBe(order.length);
      const numbers = entry.steps.flatMap((step) =>
        typeof step.goal === 'number' ? [step.goal] : [],
      );
      expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
    }
  });

  it('ひみつの分類の実績は、どれもひみつ。まだない遊びは、その issue を指す', () => {
    for (const entry of achievements) {
      if (entry.category === 'secret') expect(entry.secret).toBe(true);
      if (entry.soon !== undefined) expect(entry.soon).toBeGreaterThan(0);
    }
    expect(achievementById('boot')?.secret).toBe(true);
  });

  it('「全部」の目標は、表の数から決まる（まだない遊びは0なので、とれない）', () => {
    const context = { everyone: 4 };
    const explorer = achievementById('explorer')!;
    expect(goalOf(explorer, explorer.steps[0]!, context)).toBe(portals.length);
    for (const entry of achievements) {
      for (const step of entry.steps) {
        if (step.goal !== 'all' && step.goal !== 'half') continue;
        const goal = goalOf(entry, step, context);
        if (entry.soon === undefined) expect(goal).toBeGreaterThan(0);
        else if (entry.stat === 'dex') expect(goal).toBeNull();
      }
    }
  });

  it('人数の目標は家族の人数まで。家族がいなければ、とれない', () => {
    const meet = achievementById('meet')!;
    // 家族が5人なら、3人（銅）・5人（銀、本当は10人）・5人（金、全員）。
    expect(meet.steps.map((step) => goalOf(meet, step, { everyone: 5 }))).toEqual([3, 5, 5]);
    expect(reachedTiers(meet, 5, { everyone: 5 })).toEqual(['bronze', 'silver', 'gold']);
    expect(goalOf(meet, meet.steps[2]!, { everyone: 0 })).toBeNull();
    // 人数でも、家族の人数に関係ない目標（にぎやか）は、そのまま。
    const lively = achievementById('lively')!;
    expect(goalOf(lively, lively.steps[0]!, { everyone: 2 })).toBe(5);
  });

  it('届いた段階と、次の目標がわかる', () => {
    const walker = achievementById('walker')!;
    const context = { everyone: 3 };
    expect(reachedTiers(walker, 999, context)).toEqual([]);
    expect(reachedTiers(walker, 12_000, context)).toEqual(['bronze', 'silver']);
    expect(nextStep(walker, 12_000, context)).toEqual({ tier: 'gold', goal: 42_195 });
    expect(nextStep(walker, 50_000, context)).toBeNull();
    expect(titleOf('walker', 'gold')?.ja).toBe('マラソンランナー');
    expect(titleOf('walker', 'bronze')).toBeNull();
  });

  it('報酬は銅10・銀50・金150・虹500', () => {
    expect(achievementTiers.map(tierCoins)).toEqual([10, 50, 150, 500]);
  });
});
