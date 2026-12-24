import type { AmbiguousDate } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import type { TimelineEvent, TimelineKind } from '@/lib/api';
import {
  cardHeight,
  eraKeyOf,
  layoutScroll,
  offsetAt,
  readingAt,
  rulerAt,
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

const tate: ScrollMetrics = { vertical: true, band: 520, rem: 16, preface: 200, compact: false };
const yoko: ScrollMetrics = { ...tate, vertical: false };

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
