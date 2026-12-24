import type { AmbiguousDate, Locale } from '@family-tree/shared/pure';
import { toWareki, waerekiEras } from '@family-tree/shared/pure';
import type { TimelineEvent } from '@/lib/api';
import { detailOf } from './model';

/**
 * 巻物の年表の割り付け。どの出来事がどこに来るかを、描く前に計算で決める。
 * 描いてから測らないので、画面の外を描かずにおいても（content-visibility）位置がずれず、
 * 下の目盛りから好きな年へまっすぐ飛べる。
 *
 * 「offset」は、巻物のはじまり（日本語は右の端、ほかの言語は左の端）からの長さ（px）。
 */

/** 明治より前は「江戸」とだけ置いておく。 */
const EDO = 'Edo';
const EDO_START = 1603;

const ruNames: Record<string, string> = {
  Edo: 'Эдо',
  Meiji: 'Мэйдзи',
  Taisho: 'Тайсё',
  Showa: 'Сёва',
  Heisei: 'Хэйсэй',
  Reiwa: 'Рэйва',
};

/** 元号の名前。日本語以外ではローマ字・キリル文字で出す。 */
export function eraName(key: string, locale: Locale): string {
  if (locale === 'ru') return ruNames[key] ?? key;
  if (locale !== 'ja') return key;
  return key === EDO ? '江戸' : (waerekiEras.find((era) => era.romaji === key)?.name ?? key);
}

/**
 * その日の元号。改元の年は、月日が分かれば正しい方へ分ける
 * （1989年1月3日は昭和、2月1日は平成）。月日が分からなければ新しい方。
 */
export function eraKeyOf(date: TimelineEvent['date']): string {
  return toWareki(date as AmbiguousDate)?.era.romaji ?? EDO;
}

export interface YearBlock {
  key: string;
  year: number;
  /** 元号での年（「平成6年」の6）。明治より前は null。 */
  eraYear: number | null;
  /** 前の出来事の年から、何も起きなかった年の数。 */
  quiet: number;
  /** 出来事の列。日本語は上から下へ読み、次の列は左。ほかの言語は次の列が右。 */
  columns: TimelineEvent[][];
  /** この年の見出しがはじまるところ（前の年とのすきまを含まない）。 */
  offset: number;
  gap: number;
  size: number;
}

export interface Chapter {
  key: string;
  from: number;
  to: number;
  count: number;
  offset: number;
  /** 章の扉の長さ。 */
  opening: number;
  years: YearBlock[];
}

export interface ScrollLayout {
  chapters: Chapter[];
  total: number;
  rows: number;
  /** 1行に入る名前の長さ（全角で何文字ぶんか）。長い名前は、これに合わせて字を小さくする。 */
  letters: number;
}

export interface ScrollMetrics {
  /** 縦書き（日本語）か。 */
  vertical: boolean;
  /** 出来事を置ける高さ（px）。 */
  band: number;
  /** 1rem の px（「大きい文字」で変わる）。 */
  rem: number;
  /** 巻頭（題と前書き）の長さ（px）。 */
  preface: number;
  /** 狭い画面か（章の扉を小さくする）。 */
  compact: boolean;
}

/** 紙の札にして見せる出来事。引っ越しや学びは、紙にじかに書いた字で見せる。 */
export function isCard(event: TimelineEvent): boolean {
  return event.kind === 'birth' || event.kind === 'marriage' || event.kind === 'death';
}

/** 縦書きの1枚の幅（rem）。人の数と添え書きで決まる。scroll.css の寸法と合わせる。 */
export function stripWidth(event: TimelineEvent): number {
  const people = Math.max(1, event.personIds.length);
  const detail = detailOf(event) ? 1.35 : 0;
  return (isCard(event) ? 1.3 : 0.7) + 1.6 + people * 2.1 + detail;
}

/** 横書きの1枚の高さ（rem）。 */
export function cardHeight(event: TimelineEvent): number {
  const people = Math.max(1, event.personIds.length);
  const detail = detailOf(event) ? 1.25 : 0;
  return (isCard(event) ? 1.3 : 0.7) + 1.45 + people * 2 + detail;
}

const COLUMN = 14.5;
const GAP = 0.75;
/** 年の終わりに足す余白。札の影が、年の切れ目で切れないようにする。 */
const TAIL = 1;
/** 縦書きの1枚に、これだけの高さがあれば読める（狭い画面では、少し詰めて2段にする）。 */
const STRIP = 13;
const STRIP_COMPACT = 11;
/** 1枚の高さの上限（scroll.css の --strip-max と同じ）。 */
const STRIP_MAX = 19;

/** 出来事を列に分ける。 */
function toColumns(events: TimelineEvent[], metrics: ScrollMetrics, rows: number) {
  const columns: TimelineEvent[][] = [];
  if (metrics.vertical) {
    for (let i = 0; i < events.length; i += rows) columns.push(events.slice(i, i + rows));
    return columns;
  }
  const limit = metrics.band / metrics.rem;
  let used = 0;
  for (const event of events) {
    const height = cardHeight(event);
    const last = columns.at(-1);
    if (last && used + GAP + height <= limit) {
      last.push(event);
      used += GAP + height;
    } else {
      columns.push([event]);
      used = height;
    }
  }
  return columns;
}

/** 元号ごと・年ごとにまとめる。章の中の並びは、もとの順のまま。 */
function group(events: TimelineEvent[]) {
  const order = [EDO, ...[...waerekiEras].reverse().map((era) => era.romaji)];
  const eras = new Map<string, Map<number, TimelineEvent[]>>();
  for (const event of events) {
    const key = eraKeyOf(event.date);
    const years = eras.get(key) ?? new Map<number, TimelineEvent[]>();
    eras.set(key, years);
    const list = years.get(event.date.year);
    if (list) list.push(event);
    else years.set(event.date.year, [event]);
  }
  return order.flatMap((key) => {
    const years = eras.get(key);
    return years ? [{ key, years: [...years.entries()].sort((a, b) => a[0] - b[0]) }] : [];
  });
}

function eraRange(key: string, firstYear: number): [number, number] {
  if (key === EDO) return [Math.min(firstYear, EDO_START), 1868];
  const ordered = [...waerekiEras].reverse();
  const index = ordered.findIndex((era) => era.romaji === key);
  return [ordered[index]!.start.y, ordered[index + 1]?.start.y ?? new Date().getFullYear()];
}

export function layoutScroll(events: TimelineEvent[], metrics: ScrollMetrics): ScrollLayout {
  const { vertical, rem, band } = metrics;
  const strip = metrics.compact ? STRIP_COMPACT : STRIP;
  const rows = vertical
    ? Math.min(3, Math.max(1, Math.floor((band / rem + GAP) / (strip + GAP))))
    : 1;
  const slot = Math.min(STRIP_MAX, (band / rem - GAP * (rows - 1)) / rows);
  const letters = vertical ? Math.max(5, (slot - 3.9) / 1.24) : 9.5;
  const opening = Math.round((vertical ? (metrics.compact ? 8.5 : 12.5) : 18) * rem);
  let cursor = metrics.preface;
  let previousYear: number | null = null;

  const chapters = group(events).map(({ key, years }): Chapter => {
    const [from, to] = eraRange(key, years[0]![0]);
    const chapterOffset = cursor;
    cursor += opening;
    let first = true;
    const blocks = years.map(([year, list]): YearBlock => {
      const quiet = previousYear === null ? 0 : Math.max(0, year - previousYear - 1);
      previousYear = year;
      // 何もなかった年が続くと、そのぶん紙が白くあく（長すぎないように頭打ち）。
      const gap = Math.round((first ? 0.5 : 1.25 + Math.min(quiet, 14) * 0.7) * rem);
      first = false;
      const columns = toColumns(list, metrics, rows);
      const body = vertical
        ? 3.1 + columns.reduce((sum, column) => sum + GAP + Math.max(...column.map(stripWidth)), 0)
        : columns.length * COLUMN + (columns.length - 1) * GAP;
      const size = Math.round((body + TAIL) * rem);
      const block: YearBlock = {
        key: `${key}-${year}`,
        year,
        eraYear: key === EDO ? null : year - from + 1,
        quiet,
        columns,
        offset: cursor + gap,
        gap,
        size,
      };
      cursor += gap + size;
      return block;
    });
    // 章の終わりの余白。
    cursor += Math.round(3 * rem);
    return {
      key,
      from,
      to,
      count: years.reduce((sum, [, list]) => sum + list.length, 0),
      offset: chapterOffset,
      opening,
      years: blocks,
    };
  });
  return { chapters, total: cursor, rows, letters };
}

/** 巻物の位置と、下の目盛りの位置（0〜1）の対応。 */
export interface Knot {
  offset: number;
  at: number;
}

export interface RulerPart {
  key: string;
  /** 目盛りの上での場所（0〜1）。 */
  at: number;
  span: number;
  bars: { year: number; at: number; count: number }[];
}

/**
 * 下の目盛り。長い元号ほど広く取るが、短い元号も押せる幅を残す
 * （一部は年の長さで、残りは章ごとに同じだけ分ける）。
 */
export function rulerOf(layout: ScrollLayout): { parts: RulerPart[]; knots: Knot[] } {
  const { chapters, total } = layout;
  if (chapters.length === 0) return { parts: [], knots: [] };
  const spans = chapters.map((chapter) => {
    const first = chapter.years[0]!.year;
    const last = chapter.years.at(-1)!.year;
    return { first, length: last - first + 1 };
  });
  const sum = spans.reduce((acc, span) => acc + span.length, 0);
  const knots: Knot[] = [{ offset: 0, at: 0 }];
  let at = 0;
  const parts = chapters.map((chapter, index): RulerPart => {
    const { first, length } = spans[index]!;
    const span = 0.65 / chapters.length + (0.35 * length) / sum;
    const start = at;
    at += span;
    knots.push({ offset: chapter.offset, at: start });
    const bars = chapter.years.map((block) => {
      const place = start + (span * (block.year - first + 0.5)) / length;
      knots.push({ offset: block.offset, at: place });
      return {
        year: block.year,
        at: place,
        count: block.columns.reduce((acc, column) => acc + column.length, 0),
      };
    });
    return { key: chapter.key, at: start, span, bars };
  });
  knots.push({ offset: total, at: 1 });
  return { parts, knots };
}

function interpolate(knots: Knot[], value: number, from: keyof Knot, to: keyof Knot): number {
  if (knots.length === 0) return 0;
  if (value <= knots[0]![from]) return knots[0]![to];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    if (value > b[from]) continue;
    const width = b[from] - a[from];
    return width <= 0 ? b[to] : a[to] + ((b[to] - a[to]) * (value - a[from])) / width;
  }
  return knots.at(-1)![to];
}

export const rulerAt = (knots: Knot[], offset: number) =>
  interpolate(knots, offset, 'offset', 'at');
export const offsetAt = (knots: Knot[], at: number) => interpolate(knots, at, 'at', 'offset');

/** いま読んでいるところ（見えている端から少し入ったところ）の章と年。 */
export function readingAt(
  layout: ScrollLayout,
  offset: number,
): { chapter: Chapter; year: YearBlock } | null {
  let found: { chapter: Chapter; year: YearBlock } | null = null;
  for (const chapter of layout.chapters) {
    if (found && chapter.offset > offset) break;
    found = { chapter, year: chapter.years[0]! };
    for (const year of chapter.years) if (year.offset <= offset) found = { chapter, year };
  }
  return found;
}
