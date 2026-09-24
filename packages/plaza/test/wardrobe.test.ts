import { describe, expect, it } from 'vitest';
import {
  emptyOutfit,
  giftableItems,
  giftDay,
  keepOwned,
  nextGiftAt,
  normalizeAvatar,
  normalizeOutfit,
  rareItems,
  slots,
  starterItems,
  wearItems,
} from '../src/index';

describe('きせかえ', () => {
  it('どの場所にも、最初から着られるものと、ほかにも着られるものがある', () => {
    for (const slot of slots) {
      const inSlot = wearItems.filter((item) => item.slot === slot);
      expect(inSlot.length, slot).toBeGreaterThanOrEqual(5);
      expect(
        inSlot.some((item) => item.starter),
        slot,
      ).toBe(true);
      expect(
        inSlot.some((item) => item.rarity === 'rare'),
        slot,
      ).toBe(true);
    }
    expect(new Set(wearItems.map((item) => item.id)).size).toBe(wearItems.length);
  });

  it('レアはプレゼントでは贈れず、ゲームの景品になる', () => {
    expect(giftableItems.every((item) => item.rarity !== 'rare')).toBe(true);
    expect(rareItems.length).toBeGreaterThan(0);
    expect(starterItems.every((id) => giftableItems.some((item) => item.id === id))).toBe(true);
  });

  it('知らない服・場所の違う服は外す', () => {
    const outfit = normalizeOutfit({ hat: 'cap-red', top: 'cap-red', bottom: 'nope', extra: 'x' });
    expect(outfit).toEqual({ ...emptyOutfit(), hat: 'cap-red' });
    expect(normalizeOutfit('broken')).toEqual(emptyOutfit());
  });

  it('持っていない服は着られない', () => {
    const outfit = { ...emptyOutfit(), hat: 'crown-gold', top: 'tee-sky' };
    expect(keepOwned(outfit, starterItems)).toEqual({ ...emptyOutfit(), top: 'tee-sky' });
  });

  it('アバターに着ているものが残り、以前の形なら何も着ていない', () => {
    const avatar = normalizeAvatar({ parts: {}, outfit: { hat: 'straw-hat' } });
    expect(avatar.outfit.hat).toBe('straw-hat');
    expect(normalizeAvatar({ parts: {} }).outfit).toEqual(emptyOutfit());
  });
});

describe('1日1回のプレゼント', () => {
  it('日付は日本時間で変わる', () => {
    // 日本時間の 23:59 と、翌 0:01。
    expect(giftDay(new Date('2026-03-01T14:59:00Z'))).toBe('2026-03-01');
    expect(giftDay(new Date('2026-03-01T15:01:00Z'))).toBe('2026-03-02');
  });

  it('次に贈れるのは、日本時間の次の0時', () => {
    expect(nextGiftAt(new Date('2026-03-01T03:00:00Z')).toISOString()).toBe(
      '2026-03-01T15:00:00.000Z',
    );
    expect(nextGiftAt(new Date('2026-03-01T15:30:00Z')).toISOString()).toBe(
      '2026-03-02T15:00:00.000Z',
    );
  });
});
