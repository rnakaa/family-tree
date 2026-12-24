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

/** 章の分け方。日本語は元号、ほかの言語は西暦の10年ごと（元号は、知らない人には区切りにならない）。 */
export type ChapterStyle = 'era' | 'decade';

export const chapterStyleOf = (locale: Locale): ChapterStyle =>
  locale === 'ja' ? 'era' : 'decade';

/** 章の名前。日本語は「昭和」、英語は「1980s」、ロシア語は「1980-е」。 */
export function chapterName(key: string, locale: Locale): string {
  if (/^\d+$/.test(key)) return locale === 'ru' ? `${key}-е` : `${key}s`;
  return key === EDO ? '江戸' : (waerekiEras.find((era) => era.romaji === key)?.name ?? key);
}

/**
 * その日の元号。改元の年は、月日が分かれば正しい方へ分ける
 * （1989年1月3日は昭和、2月1日は平成）。月日が分からなければ新しい方。
 */
export function eraKeyOf(date: TimelineEvent['date']): string {
  return toWareki(date as AmbiguousDate)?.era.romaji ?? EDO;
}

const decadeOf = (year: number) => Math.floor(year / 10) * 10;

export interface YearBlock {
  key: string;
  year: number;
  /** 元号での年（「平成6年」の6）。明治より前と、西暦の章では null。 */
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
  chapters: ChapterStyle;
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

/** 章ごと・年ごとにまとめる。章の中の並びは、もとの順のまま。 */
function group(events: TimelineEvent[], style: ChapterStyle) {
  const order: string[] =
    style === 'era'
      ? [EDO, ...[...waerekiEras].reverse().map((era) => era.romaji)]
      : [...new Set(events.map((event) => decadeOf(event.date.year)))]
          .sort((a, b) => a - b)
          .map(String);
  const eras = new Map<string, Map<number, TimelineEvent[]>>();
  for (const event of events) {
    const key = style === 'era' ? eraKeyOf(event.date) : String(decadeOf(event.date.year));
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

function chapterRange(key: string, firstYear: number, style: ChapterStyle): [number, number] {
  if (style === 'decade') return [Number(key), Number(key) + 9];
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
  const opening = Math.round((vertical ? (metrics.compact ? 8.5 : 12.5) : 16) * rem);
  let cursor = metrics.preface;
  let previousYear: number | null = null;

  const chapters = group(events, metrics.chapters).map(({ key, years }): Chapter => {
    const [from, to] = chapterRange(key, years[0]![0], metrics.chapters);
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
        eraYear: metrics.chapters === 'decade' || key === EDO ? null : year - from + 1,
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

/** 読んでいるところを、年で言い表したもの。章の分け方や1年の長さが変わっても、同じ年へ戻れる。 */
export interface Place {
  key: string;
  year: number;
  /** その年から次の年（または次の章の扉）までの、どのあたりか（0〜1）。扉を見ているときは負（-1〜0）。 */
  into: number;
}

/** 年ごとの、はじまり・おわりと、章のはじめの年なら扉の長さ。 */
function stretches(layout: ScrollLayout) {
  return layout.chapters.flatMap((chapter, c) =>
    chapter.years.map((block, i) => ({
      block,
      door: i === 0 ? block.offset - chapter.offset : 0,
      end: chapter.years[i + 1]?.offset ?? layout.chapters[c + 1]?.offset ?? layout.total,
    })),
  );
}

/** 巻頭を読んでいるときは null。 */
export function placeAt(layout: ScrollLayout, offset: number): Place | null {
  const found = stretches(layout).findLast(({ block, door }) => block.offset - door <= offset);
  if (!found) return null;
  const { block, door, end } = found;
  const past = offset - block.offset;
  const into = past < 0 ? past / door : Math.min(1, past / Math.max(1, end - block.offset));
  return { key: block.key, year: block.year, into };
}

/** その年がいまの割り付けのどこにあるか。絞り込みでその年がなければ、次に古い年。 */
export function offsetOfPlace(layout: ScrollLayout, place: Place): number {
  const all = stretches(layout);
  // 改元の年は同じ年が2つあるので、まず章まで同じものを探す。
  const same =
    all.find(({ block }) => block.key === place.key) ??
    all.find(({ block }) => block.year === place.year);
  if (!same) return all.findLast(({ block }) => block.year < place.year)?.block.offset ?? 0;
  const { block, door, end } = same;
  return block.offset + place.into * (place.into < 0 ? door : end - block.offset);
}

export interface RulerLabel {
  /** 押したときに開く章（まとめた中で、いちばん古い章）。 */
  key: string;
  /** まとめた章ぜんぶ。 */
  keys: string[];
  text: string;
  span: number;
}

/**
 * 目盛りの下の名前。元号は1つずつ。西暦の章は、その幅で字が切れなくなるまで
 * 20年・50年・100年とまとめて「1950–1999」のように出す。
 *
 * width は目盛りの幅（文字の大きさの何倍か）。
 */
export function rulerLabels(
  parts: RulerPart[],
  locale: Locale,
  width: number,
  thisYear = new Date().getFullYear(),
): RulerLabel[] {
  const single = (part: RulerPart): RulerLabel => ({
    key: part.key,
    keys: [part.key],
    text: chapterName(part.key, locale),
    span: part.span,
  });
  if (chapterStyleOf(locale) === 'era') return parts.map(single);

  const join = (group: RulerPart[]): RulerLabel => {
    if (group.length === 1) return single(group[0]!);
    const last = Number(group.at(-1)!.key) + 9;
    return {
      key: group[0]!.key,
      keys: group.map((part) => part.key),
      // 今も続いている年代は、先を開けておく。
      text: `${group[0]!.key}–${last >= thisYear ? '' : last}`,
      span: group.reduce((sum, part) => sum + part.span, 0),
    };
  };
  const fits = (label: RulerLabel) => label.span * width >= label.text.length * 0.6 + 0.7;

  let groups: RulerPart[][] = [];
  for (const step of [10, 20, 50, 100]) {
    const by = new Map<number, RulerPart[]>();
    for (const part of parts) {
      const start = Math.floor(Number(part.key) / step) * step;
      by.set(start, [...(by.get(start) ?? []), part]);
    }
    groups = [...by.values()];
    // 両端は年代の途中で切れて短くなりやすいので、入らなければ隣とまとめる。
    if (step > 10) {
      if (groups.length > 1 && !fits(join(groups[0]!)))
        groups.splice(0, 2, [...groups[0]!, ...groups[1]!]);
      if (groups.length > 1 && !fits(join(groups.at(-1)!)))
        groups.splice(-2, 2, [...groups.at(-2)!, ...groups.at(-1)!]);
    }
    if (groups.every((group) => fits(join(group)))) return groups.map(join);
  }
  // それでも入らなければ、入らないものを前の年代に足していく。
  const merged: RulerPart[][] = [];
  for (const group of groups) {
    const previous = merged.at(-1);
    if (previous && !(fits(join(previous)) && fits(join(group)))) previous.push(...group);
    else merged.push([...group]);
  }
  return merged.map(join);
}
