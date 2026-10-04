import { describe, expect, it } from 'vitest';
import {
  catalog,
  catalogItem,
  fitsLoadout,
  inWindow,
  itemKinds,
  loadoutSlots,
  onSale,
  petItems,
  windowLastDay,
} from '../src/catalog/index.js';
import { itemRarities, prices, wearPriceRange } from '../src/economy.js';
import { petSpecies, sanitizePetName } from '../src/pets.js';
import { giftableItems, rareItems, starterItems, wearItems } from '../src/wardrobe.js';

describe('品物の表（#24）', () => {
  it('id はかぶらず、服は今の id のまま全部入っている', () => {
    const ids = catalog.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const wear of wearItems) {
      const item = catalogItem(wear.id);
      expect(item?.kind).toBe('wear');
      expect(item?.kind === 'wear' && item.wear).toBe(wear);
    }
  });

  it('種類とレア度は決まったもの。名前は3つの言語で持つ', () => {
    for (const item of catalog) {
      expect(itemKinds).toContain(item.kind);
      expect(itemRarities).toContain(item.rarity);
      for (const text of [item.name, item.description].filter(Boolean)) {
        expect(text!.ja && text!.en && text!.ru).toBeTruthy();
      }
    }
  });

  it('服の値段は範囲の中。最初から持っている服と、レア以上は売らない（期間限定を除く）', () => {
    for (const item of catalog.filter((entry) => entry.kind === 'wear')) {
      if (item.kind !== 'wear') continue;
      if (item.limited) {
        // 期間限定の服は、その期間だけ決めごとの値段で売る。買って贈るのはよいが、
        // 無料の1日1回のプレゼントや景品にはならない。
        expect(item.price).toBeGreaterThanOrEqual(prices.limited[0]);
        expect(item.price).toBeLessThanOrEqual(prices.limited[1]);
        expect(item.prizeOnly).toBe(false);
        expect(item.giftable).toBe(true);
        expect(giftableItems.some((entry) => entry.id === item.id)).toBe(false);
        expect(rareItems.some((entry) => entry.id === item.id)).toBe(false);
        continue;
      }
      if (item.wear.starter || item.rarity === 'rare' || item.rarity === 'epic') {
        expect(item.price).toBeNull();
        continue;
      }
      const [low, high] = wearPriceRange[item.rarity];
      expect(item.price).toBeGreaterThanOrEqual(low);
      expect(item.price).toBeLessThanOrEqual(high);
    }
    expect(starterItems.every((id) => catalogItem(id)?.price === null)).toBe(true);
  });

  it('花の種は数を持てて、値段は決めごと（economy.ts）の範囲の中', () => {
    const seeds = catalog.filter((item) => item.kind === 'seed');
    expect(seeds.length).toBeGreaterThan(0);
    for (const item of seeds) {
      expect(item.stackable).toBe(true);
      expect(item.price).toBeGreaterThanOrEqual(prices.seeds[0]);
      expect(item.price).toBeLessThanOrEqual(prices.seeds[1]);
    }
    // 服は1着ずつ。
    expect(catalog.filter((item) => item.kind === 'wear').every((item) => !item.stackable)).toBe(
      true,
    );
  });

  it('期間限定の品は、その期間だけお店に並ぶ。景品だけの品は並ばない', () => {
    const base = catalogItem('seed-tulip')!;
    expect(onSale(base, '2030-01-01')).toBe(true);
    const limited = { ...base, limited: { from: '2030-12-01', to: '2030-12-25' } };
    expect(onSale(limited, '2030-11-30')).toBe(false);
    expect(onSale(limited, '2030-12-01')).toBe(true);
    expect(onSale(limited, '2030-12-25')).toBe(true);
    expect(onSale(limited, '2030-12-26')).toBe(false);
    expect(onSale({ ...base, prizeOnly: true }, '2030-01-01')).toBe(false);
    expect(onSale({ ...base, price: null }, '2030-01-01')).toBe(false);
  });

  it('毎年の期間と、年をまたぐ期間を見分ける', () => {
    const autumn = { from: '09-15', to: '11-30' };
    expect(inWindow(autumn, '2031-09-14')).toBe(false);
    expect(inWindow(autumn, '2031-09-15')).toBe(true);
    expect(inWindow(autumn, '2032-11-30')).toBe(true);
    expect(windowLastDay(autumn, '2031-10-01')).toBe('2031-11-30');

    const newYear = { from: '12-26', to: '01-07' };
    expect(inWindow(newYear, '2031-12-31')).toBe(true);
    expect(inWindow(newYear, '2032-01-07')).toBe(true);
    expect(inWindow(newYear, '2032-01-08')).toBe(false);
    expect(windowLastDay(newYear, '2031-12-28')).toBe('2032-01-07');
    expect(windowLastDay(newYear, '2032-01-03')).toBe('2032-01-07');

    const once = { from: '2031-05-01', to: '2031-05-05' };
    expect(inWindow(once, '2031-05-03')).toBe(true);
    expect(inWindow(once, '2032-05-03')).toBe(false);
  });

  it('季節の期間限定の服は、その季節だけお店に並ぶ', () => {
    const maple = catalogItem('beanie-maple')!;
    expect(onSale(maple, '2031-10-10')).toBe(true);
    expect(onSale(maple, '2031-12-10')).toBe(false);
    expect(onSale(catalogItem('beanie-santa')!, '2031-12-10')).toBe(true);
  });

  it('身につける場所には、その種類の品だけを置ける', () => {
    expect(loadoutSlots).toContain('pet');
    expect(fitsLoadout('pet', catalogItem('pet-cat')!)).toBe(true);
    expect(fitsLoadout('pet', catalogItem('seed-tulip')!)).toBe(false);
    expect(fitsLoadout('pet', catalogItem(wearItems[0]!.id)!)).toBe(false);
  });
});

describe('おとものペット（#44）', () => {
  it('ねこ・いぬ・ひよこ・うさぎ・ペンギンはお店で売り、きつねとドラゴンは景品だけ', () => {
    const species = petItems.map((item) => item.pet.species).sort();
    expect(species).toEqual([...petSpecies].sort());
    for (const item of petItems) {
      expect(item.stackable).toBe(false);
      if (item.rarity === 'rare' || item.rarity === 'epic') {
        expect(item.prizeOnly).toBe(true);
        expect(item.price).toBeNull();
      } else {
        expect(item.prizeOnly).toBe(false);
        expect(item.price).toBeGreaterThan(0);
      }
    }
    expect(petItems.find((item) => item.pet.species === 'fox')?.rarity).toBe('rare');
    expect(petItems.find((item) => item.pet.species === 'dragon')?.rarity).toBe('epic');
  });

  it('名前は整えて、10字まで。何も残らなければ null', () => {
    expect(sanitizePetName('  ポチ  ')).toBe('ポチ');
    expect(sanitizePetName('ぽ\nち')).toBe('ぽ ち');
    expect(sanitizePetName('あいうえおかきくけこさしす')).toBe('あいうえおかきくけこ');
    expect(sanitizePetName('   ')).toBeNull();
  });
});
