import { describe, expect, it } from 'vitest';
import { catalogItem, seedItems } from '../src/catalog/index.js';
import { prices } from '../src/economy.js';
import {
  canPlant,
  daysBetween,
  FREE_FLOWER,
  flowerIds,
  flowers,
  growthOf,
  SLEEP_AFTER_DAYS,
} from '../src/garden.js';

describe('みんなの花壇（#45）', () => {
  it('水をもらった日の数で、種 → 芽 → つぼみ → 花と育つ', () => {
    const base = { flower: 'tulip' as const, plantedOn: '2031-04-01', today: '2031-04-01' };
    expect(growthOf({ ...base, wateredDays: 0, lastWatered: null }).stage).toBe('seed');
    expect(growthOf({ ...base, wateredDays: 1, lastWatered: '2031-04-01' }).stage).toBe('sprout');
    expect(growthOf({ ...base, wateredDays: 2, lastWatered: '2031-04-01' }).stage).toBe('bud');
    expect(growthOf({ ...base, wateredDays: 3, lastWatered: '2031-04-01' })).toMatchObject({
      stage: 'bud',
      daysLeft: 1,
    });
    expect(growthOf({ ...base, wateredDays: 4, lastWatered: '2031-04-01' })).toMatchObject({
      stage: 'bloom',
      daysLeft: 0,
    });
    // 野の花（最初の種）は3日で咲く。
    expect(flowers[FREE_FLOWER].days).toBe(3);
  });

  it('水をもらえない日が続くと眠る。枯れずに、水をやると起きる', () => {
    // バラは6日で咲き、3日目からつぼみ。
    const planted = { flower: 'rose' as const, wateredDays: 3, plantedOn: '2031-04-01' };
    expect(growthOf({ ...planted, lastWatered: '2031-04-02', today: '2031-04-04' }).sleeping).toBe(
      false,
    );
    const asleep = growthOf({
      ...planted,
      lastWatered: '2031-04-02',
      today: `2031-04-0${2 + SLEEP_AFTER_DAYS}`,
    });
    expect(asleep).toMatchObject({ sleeping: true, stage: 'bud' });
    // 何日たっても、なくならない。
    expect(growthOf({ ...planted, lastWatered: '2031-04-02', today: '2032-04-02' }).stage).toBe(
      'bud',
    );
    // 水をやった日は起きている。
    expect(
      growthOf({ ...planted, wateredDays: 4, lastWatered: '2032-04-02', today: '2032-04-02' })
        .sleeping,
    ).toBe(false);
    // 一度も水をもらっていなければ、植えた日から数える。
    expect(
      growthOf({ ...planted, wateredDays: 0, lastWatered: null, today: '2031-04-04' }).sleeping,
    ).toBe(true);
  });

  it('日数は、月や年をまたいでも数えられる', () => {
    expect(daysBetween('2031-01-31', '2031-02-01')).toBe(1);
    expect(daysBetween('2031-12-31', '2032-01-02')).toBe(2);
    expect(daysBetween('2032-03-01', '2032-02-28')).toBe(-2);
  });

  it('空いている花壇にはだれでもまけ、植わっていれば持ち主と植えた人だけが植えかえられる', () => {
    expect(canPlant({ planted: false, ownerId: 'a', plantedBy: null }, 'z')).toBe(true);
    expect(canPlant({ planted: true, ownerId: 'a', plantedBy: 'b' }, 'a')).toBe(true);
    expect(canPlant({ planted: true, ownerId: 'a', plantedBy: 'b' }, 'b')).toBe(true);
    expect(canPlant({ planted: true, ownerId: 'a', plantedBy: 'b' }, 'z')).toBe(false);
    expect(canPlant({ planted: true, ownerId: null, plantedBy: null }, 'z')).toBe(false);
  });

  it('種はお店で1つずつ売り、最初の種（野の花）は売らない', () => {
    const sold = seedItems.map((item) => item.seed.flower).sort();
    expect(sold).toEqual(flowerIds.filter((id) => id !== FREE_FLOWER).sort());
    for (const item of seedItems) {
      expect(item.stackable).toBe(true);
      expect(item.prizeOnly).toBe(false);
      expect(item.price).toBeGreaterThanOrEqual(prices.seeds[0]);
      expect(item.price).toBeLessThanOrEqual(prices.seeds[1]);
      expect(catalogItem(item.id)).toBe(item);
    }
  });
});
