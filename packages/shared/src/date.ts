import { z } from 'zod';

/**
 * 曖昧な日付（要件 7章・10章）。
 * 「1932年頃」「昭和7年」のように、月日が不明でも保持できる形にする。
 */
export const dateQualifiers = ['exact', 'about', 'before', 'after'] as const;
export const dateQualifierSchema = z.enum(dateQualifiers);
export type DateQualifier = z.infer<typeof dateQualifierSchema>;

export const calendars = ['gregorian', 'wareki'] as const;
export const calendarSchema = z.enum(calendars);
export type Calendar = z.infer<typeof calendarSchema>;

export const ambiguousDateSchema = z
  .object({
    year: z.int().min(1).max(3000),
    month: z.int().min(1).max(12).optional(),
    day: z.int().min(1).max(31).optional(),
    qualifier: dateQualifierSchema.default('exact'),
    calendar: calendarSchema.default('gregorian'),
    /** 元の入力をそのまま残す（「昭和七年ごろ」など）。表示の最終手段。 */
    text: z.string().max(120).optional(),
  })
  .refine((d) => d.day === undefined || d.month !== undefined, {
    message: '日が入っているのに月がありません',
    path: ['month'],
  })
  .refine(
    (d) => d.day === undefined || d.month === undefined || isRealDate(d.year, d.month, d.day),
    {
      message: '存在しない日付です',
      path: ['day'],
    },
  );

export type AmbiguousDate = z.infer<typeof ambiguousDateSchema>;

function isRealDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * 並べ替え用の推定日。月日が不明なら年の中央（7/1）に寄せる。
 * DBの `*_sort` 列に入れる値で、表示には使わない。
 */
export function estimateDate(date: AmbiguousDate | null | undefined): Date | null {
  if (!date) return null;
  const { year, month, day } = date;
  if (month === undefined) return new Date(Date.UTC(year, 6, 1));
  if (day === undefined) return new Date(Date.UTC(year, month - 1, 15));
  return new Date(Date.UTC(year, month - 1, day));
}

/** 並べ替えキー（YYYYMMDD の整数）。不明な部分は 0 埋めで早い側に寄せる。 */
export function dateSortKey(date: AmbiguousDate | null | undefined): number {
  if (!date) return Number.POSITIVE_INFINITY;
  return date.year * 10000 + (date.month ?? 0) * 100 + (date.day ?? 0);
}

/** 曖昧な日付が完全な1日を指しているか（年齢計算の精度判定に使う）。 */
export function isPreciseDate(date: AmbiguousDate | null | undefined): boolean {
  return !!date && date.qualifier === 'exact' && date.month !== undefined && date.day !== undefined;
}

/** 元号の定義。開始日は改元日（グレゴリオ暦）。 */
export const waerekiEras = [
  { name: '令和', romaji: 'Reiwa', abbr: 'R', start: { y: 2019, m: 5, d: 1 } },
  { name: '平成', romaji: 'Heisei', abbr: 'H', start: { y: 1989, m: 1, d: 8 } },
  { name: '昭和', romaji: 'Showa', abbr: 'S', start: { y: 1926, m: 12, d: 25 } },
  { name: '大正', romaji: 'Taisho', abbr: 'T', start: { y: 1912, m: 7, d: 30 } },
  { name: '明治', romaji: 'Meiji', abbr: 'M', start: { y: 1868, m: 10, d: 23 } },
] as const;

export type WarekiEra = (typeof waerekiEras)[number];

export interface WarekiDate {
  era: WarekiEra;
  /** 元年は 1。 */
  year: number;
}

/**
 * 西暦から和暦へ。月日が不明な年は、その年に複数の元号がまたがる場合でも
 * 年末時点の元号を採る（「昭和元年」より「昭和1年」の方が誤解が少ないため元年表記も返す）。
 */
export function toWareki(date: AmbiguousDate): WarekiDate | null {
  const m = date.month ?? 12;
  const d = date.day ?? 31;
  const key = date.year * 10000 + m * 100 + d;
  for (const era of waerekiEras) {
    const startKey = era.start.y * 10000 + era.start.m * 100 + era.start.d;
    if (key >= startKey) return { era, year: date.year - era.start.y + 1 };
  }
  return null;
}

/** 和暦から西暦の年へ。元号が不明なら null。 */
export function warekiToGregorianYear(eraName: string, eraYear: number): number | null {
  const era = waerekiEras.find(
    (e) => e.name === eraName || e.romaji.toLowerCase() === eraName.toLowerCase(),
  );
  if (!era) return null;
  return era.start.y + eraYear - 1;
}

/** 満年齢。生年月日が曖昧なときは概算（`approximate: true`）。 */
export function calcAge(
  birth: AmbiguousDate | null | undefined,
  at: AmbiguousDate | Date | null | undefined = new Date(),
): { years: number; approximate: boolean } | null {
  if (!birth) return null;
  const end = at instanceof Date ? dateToAmbiguous(at) : at;
  if (!end) return null;
  let years = end.year - birth.year;
  const bm = birth.month ?? 7;
  const bd = birth.day ?? 1;
  const em = end.month ?? 12;
  const ed = end.day ?? 31;
  if (em * 100 + ed < bm * 100 + bd) years -= 1;
  if (years < 0) return null;
  return { years, approximate: !isPreciseDate(birth) || !isPreciseDate(end) };
}

export function dateToAmbiguous(d: Date): AmbiguousDate {
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    qualifier: 'exact',
    calendar: 'gregorian',
  };
}

const gedcomMonths = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

const gedcomQualifierPrefix: Record<DateQualifier, string> = {
  exact: '',
  about: 'ABT ',
  before: 'BEF ',
  after: 'AFT ',
};

/** GEDCOM 5.5.1 の DATE 値へ。例: `ABT 1932`、`BEF 3 MAR 1940`。 */
export function toGedcomDate(date: AmbiguousDate): string {
  const parts: string[] = [];
  if (date.day !== undefined) parts.push(String(date.day));
  if (date.month !== undefined) parts.push(gedcomMonths[date.month - 1]!);
  parts.push(String(date.year));
  return gedcomQualifierPrefix[date.qualifier] + parts.join(' ');
}

/** GEDCOMのDATE値から曖昧な日付へ。解釈できなければ `text` だけを持つ値を返す。 */
export function fromGedcomDate(value: string): AmbiguousDate | null {
  const raw = value.trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  let qualifier: DateQualifier = 'exact';
  let body = upper;
  for (const [q, prefix] of Object.entries(gedcomQualifierPrefix) as [DateQualifier, string][]) {
    if (prefix && upper.startsWith(prefix)) {
      qualifier = q;
      body = upper.slice(prefix.length);
      break;
    }
  }
  // BETWEEN ... AND ... / FROM ... TO ... は範囲。先頭の日付を「頃」として扱う。
  const range = body.match(/^(?:BET|FROM)\s+(.+?)\s+(?:AND|TO)\s+/);
  if (range) {
    qualifier = 'about';
    body = range[1]!;
  }
  const tokens = body.trim().split(/\s+/);
  const year = Number(tokens.at(-1));
  if (!Number.isInteger(year) || year < 1 || year > 3000) return null;
  let month: number | undefined;
  let day: number | undefined;
  if (tokens.length >= 2) {
    const idx = gedcomMonths.indexOf(tokens.at(-2) as (typeof gedcomMonths)[number]);
    if (idx >= 0) month = idx + 1;
  }
  if (tokens.length >= 3 && month !== undefined) {
    const n = Number(tokens.at(-3));
    if (Number.isInteger(n) && n >= 1 && n <= 31) day = n;
  }
  const parsed: AmbiguousDate = { year, month, day, qualifier, calendar: 'gregorian' };
  // 解釈しきれなかった表現（範囲や書式違い）は原文を残す。
  if (toGedcomDate(parsed) !== raw.toUpperCase()) parsed.text = raw;
  return parsed;
}
