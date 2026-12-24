import { describe, expect, it } from 'vitest';
import { catalogItem, seedItems } from '../src/catalog/index.js';
import { prices } from '../src/economy.js';
import * as garden from '../src/garden.js';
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

describe('色ちがい・天気・生き物（#45）', () => {
  const { flowers, flowerIds, visitorIds, visitors } = garden;

  it('どの花にも、ふつう・めずらしい・夢の色があり、名前は3言語そろっている', () => {
    for (const id of flowerIds) {
      const spec = flowers[id];
      const rarities = new Set(spec.varieties.map((entry) => entry.rarity));
      expect([...rarities].sort()).toEqual(['common', 'dream', 'rare']);
      expect(new Set(spec.varieties.map((entry) => entry.id)).size).toBe(spec.varieties.length);
      expect(spec.rebloom).toBeGreaterThan(0);
      for (const entry of spec.varieties) {
        expect(Object.values(entry.name).every((name) => name.trim().length > 0)).toBe(true);
      }
    }
    for (const id of visitorIds) {
      expect(Object.values(visitors[id].name).every(Boolean)).toBe(true);
      expect(Object.values(visitors[id].hint).every(Boolean)).toBe(true);
    }
  });

  it('お店の種から夢の色は咲かない。手伝う人が多いほど、めずらしい色が出やすい', () => {
    for (const roll of [0, 0.05, 0.3, 0.999]) {
      for (const id of flowerIds) {
        expect(garden.rollVariety(id, 10, () => roll).rarity).not.toBe('dream');
      }
    }
    expect(garden.rareChance(1)).toBeLessThan(garden.rareChance(3));
    expect(garden.rareChance(100)).toBe(0.4);
  });

  it('かけ合わせられるのは同じ花の色ちがいだけで、出るのはめずらしい色か夢の色', () => {
    const red = { flower: 'tulip', variety: 'red' } as const;
    expect(garden.canCross(red, { flower: 'tulip', variety: 'white' })).toBe(true);
    expect(garden.canCross(red, red)).toBe(false);
    expect(garden.canCross(red, { flower: 'rose', variety: 'white' })).toBe(false);
    expect(garden.crossVariety('tulip', ['red', 'white'], () => 0.3).rarity).toBe('rare');
    expect(garden.crossVariety('tulip', ['flame', 'white'], () => 0.3).rarity).toBe('dream');
  });

  it('摘むとつぼみに戻り、種からより早くまた咲く', () => {
    const base = {
      flower: 'rose',
      lastWatered: '2026-06-10',
      plantedOn: '2026-06-01',
      today: '2026-06-10',
    } as const;
    expect(garden.growthOf({ ...base, wateredDays: 8, cutDays: 8 })).toMatchObject({
      stage: 'bud',
      daysLeft: flowers.rose.rebloom,
    });
    expect(
      garden.growthOf({ ...base, wateredDays: 8 + flowers.rose.rebloom, cutDays: 8 }).stage,
    ).toBe('bloom');
    expect(flowers.rose.rebloom).toBeLessThan(flowers.rose.days);
  });

  it('天気と生き物は日付だけで決まり、1年のうちに全部の生き物に会える', () => {
    const blooming = flowerIds.map((flower) => ({ personId: `p-${flower}`, flower }));
    const met = new Set<string>();
    for (let n = 0; n < 366; n++) {
      const day = new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
      const month = Number(day.slice(5, 7));
      const season =
        month < 3 || month === 12
          ? 'winter'
          : month < 6
            ? 'spring'
            : month < 9
              ? 'summer'
              : 'autumn';
      const weather = garden.gardenWeather(day, season);
      expect(garden.gardenWeather(day, season)).toBe(weather);
      if (weather === 'snow') expect(season).toBe('winter');
      for (const evening of [false, true]) {
        const now = garden.visitorsNow({ day, season, evening, weather, blooming });
        expect(now.length).toBeLessThanOrEqual(garden.VISITORS_MAX);
        for (const guest of now) met.add(guest.id);
        expect(garden.visitorsNow({ day, season, evening, weather, blooming: [] })).toEqual([]);
      }
    }
    expect([...met].sort()).toEqual([...visitorIds].sort());
  });
});
