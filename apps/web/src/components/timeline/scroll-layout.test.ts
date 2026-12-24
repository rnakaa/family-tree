import type { AmbiguousDate } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import type { TimelineEvent, TimelineKind } from '@/lib/api';
import {
  cardHeight,
  chapterName,
  chapterStyleOf,
  eraKeyOf,
  layoutScroll,
  offsetAt,
  offsetOfPlace,
  placeAt,
  readingAt,
  rulerAt,
  rulerLabels,
  rulerOf,
  type ScrollMetrics,
} from './scroll-layout';

const date = (year: number, month?: number, day?: number): AmbiguousDate => ({
  year,
  month,
  day,
  qualifier: 'exact',
  calendar: 'gregorian',
});

function event(id: string, at: AmbiguousDate, kind: TimelineKind = 'birth'): TimelineEvent {
  const people = kind === 'marriage' ? ['a', 'b'] : ['a'];
  return { id, kind, date: at, sort: at.year * 10000, personIds: people };
}

const tate: ScrollMetrics = {
  vertical: true,
  chapters: 'era',
  band: 520,
  rem: 16,
  preface: 200,
  compact: false,
};
const yoko: ScrollMetrics = { ...tate, vertical: false, chapters: 'decade' };

const events = [
  event('meiji', date(1890, 2, 1)),
  event('taisho', date(1915, 4, 3), 'marriage'),
  event('showa-last', date(1989, 1, 3)),
  event('heisei-first', date(1989, 2, 1)),
  ...Array.from({ length: 25 }, (_, i) => event(`busy-${i}`, date(1994, 5, i + 1))),
  event('reiwa', date(2024)),
];

describe('巻物の年表の割り付け', () => {
  it('改元の年は、月日で正しい元号に分ける', () => {
    expect(eraKeyOf(date(1989, 1, 3))).toBe('Showa');
    expect(eraKeyOf(date(1989, 2, 1))).toBe('Heisei');
    expect(eraKeyOf(date(1989))).toBe('Heisei');
    expect(eraKeyOf(date(1850))).toBe('Edo');
    const layout = layoutScroll(events, tate);
    const showa = layout.chapters.find((chapter) => chapter.key === 'Showa')!;
    const heisei = layout.chapters.find((chapter) => chapter.key === 'Heisei')!;
    expect(showa.years.at(-1)).toMatchObject({ year: 1989, eraYear: 64 });
    expect(heisei.years[0]).toMatchObject({ year: 1989, eraYear: 1 });
  });

  it.each([
    ['縦書き', tate],
    ['横書き', yoko],
  ])('%s：出来事を1つも落とさず、古い順に、重ならずに並べる', (_, metrics) => {
    const { chapters, total } = layoutScroll(events, metrics);
    const blocks = chapters.flatMap((chapter) => chapter.years);
    expect(blocks.flatMap((block) => block.columns.flat().map((item) => item.id))).toEqual(
      events.map((item) => item.id),
    );
    let end = metrics.preface;
    for (const block of blocks) {
      expect(block.offset).toBeGreaterThanOrEqual(end);
      expect(block.size).toBeGreaterThan(0);
      end = block.offset + block.size;
    }
    expect(total).toBeGreaterThanOrEqual(end);
  });

  it('横書きの列は、置ける高さからはみ出さない', () => {
    for (const band of [220, 400, 700]) {
      for (const chapter of layoutScroll(events, { ...yoko, band }).chapters)
        for (const year of chapter.years)
          for (const column of year.columns) {
            const height = column.reduce((sum, item) => sum + cardHeight(item) + 0.75, -0.75) * 16;
            expect(column.length === 1 || height <= band).toBe(true);
          }
    }
  });

  it('低い画面では1段、高い画面では何段かに積む', () => {
    expect(layoutScroll(events, { ...tate, band: 180 }).rows).toBe(1);
    expect(layoutScroll(events, { ...tate, band: 480 }).rows).toBe(2);
    expect(layoutScroll(events, { ...tate, band: 2000 }).rows).toBe(3);
  });

  it('目盛りと巻物の位置は、行って戻ると同じところ', () => {
    const layout = layoutScroll(events, tate);
    const { knots, parts } = rulerOf(layout);
    expect(parts.reduce((sum, part) => sum + part.span, 0)).toBeCloseTo(1);
    for (let i = 1; i < knots.length; i++) {
      expect(knots[i]!.at).toBeGreaterThanOrEqual(knots[i - 1]!.at);
      expect(knots[i]!.offset).toBeGreaterThanOrEqual(knots[i - 1]!.offset);
    }
    for (const chapter of layout.chapters)
      for (const year of chapter.years)
        expect(offsetAt(knots, rulerAt(knots, year.offset))).toBeCloseTo(year.offset, 3);
  });

  it('いま読んでいる章と年が分かる', () => {
    const layout = layoutScroll(events, tate);
    expect(readingAt(layout, 0)?.chapter.key).toBe('Meiji');
    const heisei = layout.chapters.find((chapter) => chapter.key === 'Heisei')!;
    expect(readingAt(layout, heisei.years[1]!.offset + 5)?.year.year).toBe(1994);
    expect(readingAt(layout, layout.total)?.year.year).toBe(2024);
    expect(readingAt(layoutScroll([], tate), 0)).toBeNull();
  });
});

describe('言語ごとの章の分け方', () => {
  const names = (locale: 'ja' | 'en' | 'ru') =>
    layoutScroll(events, {
      ...tate,
      vertical: locale === 'ja',
      chapters: chapterStyleOf(locale),
    }).chapters.map((chapter) => chapterName(chapter.key, locale));

  it('日本語は元号、英語とロシア語は西暦の10年ごと', () => {
    expect(names('ja')).toEqual(['明治', '大正', '昭和', '平成', '令和']);
    expect(names('en')).toEqual(['1890s', '1910s', '1980s', '1990s', '2020s']);
    expect(names('ru')).toEqual(['1890-е', '1910-е', '1980-е', '1990-е', '2020-е']);
  });

  it('西暦の章では、改元の年も1つにまとまり、元号の年を持たない', () => {
    const { chapters } = layoutScroll(events, yoko);
    const eighties = chapters.find((chapter) => chapter.key === '1980')!;
    expect(eighties).toMatchObject({ from: 1980, to: 1989, count: 2 });
    expect(eighties.years).toHaveLength(1);
    expect(eighties.years[0]!.eraYear).toBeNull();
  });

  it('分け方が変わっても、読んでいた年に戻れる', () => {
    const from = layoutScroll(events, tate);
    const to = layoutScroll(events, yoko);
    for (const block of from.chapters.flatMap((chapter) => chapter.years)) {
      const place = placeAt(from, block.offset + block.size / 2)!;
      expect(readingAt(to, offsetOfPlace(to, place) + 1)?.year.year).toBe(block.year);
      expect(offsetOfPlace(from, place)).toBeCloseTo(block.offset + block.size / 2, 3);
    }
    expect(placeAt(from, 0)).toBeNull();
    // 章の扉を見ているときは、前の章の終わりではなく、その章のはじめの年。
    for (const chapter of from.chapters) {
      const door = placeAt(from, chapter.offset + 20)!;
      expect(door.year).toBe(chapter.years[0]!.year);
      expect(offsetOfPlace(from, door)).toBeCloseTo(chapter.offset + 20, 3);
      expect(readingAt(to, offsetOfPlace(to, door) + 1)?.year.year).toBe(door.year);
    }
    // その年の出来事が絞り込みで消えていたら、いちばん近い前の年へ。
    const near = offsetOfPlace(to, { key: '1970-1975', year: 1975, into: 0.5 });
    expect(readingAt(to, near + 1)?.year.year).toBe(1915);
  });
});

describe('目盛りの下の名前', () => {
  const century = Array.from({ length: 14 }, (_, i) => event(`e${i}`, date(1895 + i * 10)));
  const parts = rulerOf(layoutScroll(century, yoko)).parts;
  const texts = (locale: 'en' | 'ru', width: number) =>
    rulerLabels(parts, locale, width, 2026).map((label) => label.text);

  it('広ければ10年ごと、狭ければまとめて、どの幅でも字が切れない', () => {
    expect(texts('en', 90)).toHaveLength(14);
    expect(texts('en', 90)[0]).toBe('1890s');
    expect(texts('ru', 90)[13]).toBe('2020-е');
    expect(texts('ru', 24)).toEqual(['1890–1949', '1950–1999', '2000–']);
    for (const locale of ['en', 'ru'] as const)
      for (let width = 10; width < 120; width += 1) {
        const labels = rulerLabels(parts, locale, width, 2026);
        expect(labels.flatMap((label) => label.keys)).toEqual(parts.map((part) => part.key));
        expect(labels.reduce((sum, label) => sum + label.span, 0)).toBeCloseTo(1);
        for (const label of labels)
          expect(label.span * width).toBeGreaterThanOrEqual(label.text.length * 0.6);
      }
  });

  it('日本語の元号は、まとめない', () => {
    const eras = rulerOf(layoutScroll(events, tate)).parts;
    expect(rulerLabels(eras, 'ja', 24).map((label) => label.text)).toEqual([
      '明治',
      '大正',
      '昭和',
      '平成',
      '令和',
    ]);
  });
});
