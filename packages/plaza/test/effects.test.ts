import { describe, expect, it } from 'vitest';
import { catalog } from '../src/catalog';
import { sceneryLook, sceneryVariants, validVariant, weatherVariants } from '../src/effects';

describe('ひろば全体の効き目（#28）', () => {
  it('景色はどれも、季節と夕方の組み合わせで見た目が決まっている', () => {
    for (const variant of sceneryVariants) {
      expect(sceneryLook[variant]).toBeDefined();
    }
    expect(Object.keys(sceneryLook).sort()).toEqual([...sceneryVariants].sort());
  });

  it('選べるのは、その種類の景色・お天気だけ', () => {
    expect(validVariant('scenery', 'yozakura')).toBe(true);
    expect(validVariant('weather', 'rainbow')).toBe(true);
    expect(validVariant('scenery', 'rainbow')).toBe(false);
    expect(validVariant('weather', 'yozakura')).toBe(false);
    expect(validVariant('weather', 'sunny')).toBe(false);
    expect(weatherVariants).toEqual(['rain', 'snow', 'rainbow']);
  });

  it('特別な品は、景色（7日）・お天気（1時間）・花火（その場）の3つ', () => {
    const specials = catalog.flatMap((item) => (item.kind === 'special' ? [item] : []));
    expect(
      Object.fromEntries(specials.map((item) => [item.special.effect, item.special.hours])),
    ).toEqual({ scenery: 7 * 24, weather: 1, fireworks: 0 });
    for (const item of specials) expect(item.stackable).toBe(true);
  });
});
