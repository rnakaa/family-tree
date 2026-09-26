import { describe, expect, it } from 'vitest';
import {
  catalog,
  catalogItem,
  fitsLoadout,
  itemKinds,
  loadoutSlots,
  onSale,
} from '../src/catalog/index.js';
import { itemRarities, prices, wearPriceRange } from '../src/economy.js';
import { starterItems, wearItems } from '../src/wardrobe.js';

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

  it('服の値段は範囲の中。最初から持っている服と、レア以上は売らない', () => {
    for (const item of catalog.filter((entry) => entry.kind === 'wear')) {
      if (item.kind !== 'wear') continue;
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

  it('エサは数を持てて、値段は決めごと（economy.ts）の範囲の中', () => {
    const baits = catalog.filter((item) => item.kind === 'bait');
    expect(baits.length).toBeGreaterThan(0);
    for (const item of baits) {
      expect(item.stackable).toBe(true);
      expect(item.price).toBeGreaterThanOrEqual(prices.bait[0]);
      expect(item.price).toBeLessThanOrEqual(prices.bait[1]);
    }
    // 服は1着ずつ。
    expect(catalog.filter((item) => item.kind === 'wear').every((item) => !item.stackable)).toBe(
      true,
    );
  });

  it('期間限定の品は、その期間だけお店に並ぶ。景品だけの品は並ばない', () => {
    const base = catalogItem('bait-worm')!;
    expect(onSale(base, '2030-01-01')).toBe(true);
    const limited = { ...base, limited: { from: '2030-12-01', to: '2030-12-25' } };
    expect(onSale(limited, '2030-11-30')).toBe(false);
    expect(onSale(limited, '2030-12-01')).toBe(true);
    expect(onSale(limited, '2030-12-25')).toBe(true);
    expect(onSale(limited, '2030-12-26')).toBe(false);
    expect(onSale({ ...base, prizeOnly: true }, '2030-01-01')).toBe(false);
    expect(onSale({ ...base, price: null }, '2030-01-01')).toBe(false);
  });

  it('身につける場所には、その種類の品だけを置ける', () => {
    expect(loadoutSlots).toContain('bait');
    expect(fitsLoadout('bait', catalogItem('bait-worm')!)).toBe(true);
    expect(fitsLoadout('rod', catalogItem('bait-worm')!)).toBe(false);
    expect(fitsLoadout('bait', catalogItem(wearItems[0]!.id)!)).toBe(false);
  });
});
