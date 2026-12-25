import {
  type AmbiguousDate,
  calcAge,
  displayName,
  type Locale,
  type PersonNames,
  toWareki,
} from '@family-tree/shared/pure';

export type CalendarPreference = 'gregorian' | 'wareki';

export interface DisplayContext {
  locale: Locale;
  calendar: CalendarPreference;
}

export function nameOf(
  names: Partial<PersonNames>,
  context: DisplayContext,
  givenOnly = false,
): string {
  return displayName(names, { locale: context.locale, givenOnly });
}

/** 曖昧な日付を読みやすく。和暦は日本語のときだけ選べる（要件 6章）。 */
export function formatDate(
  date: AmbiguousDate | null | undefined,
  context: DisplayContext,
): string {
  if (!date) return '';
  // 「昭和七年ごろ」のような日本語の原文は、日本語の画面でだけそのまま見せる。
  const readable = context.locale === 'ja' || !/[\u3040-\u30ff\u4e00-\u9fff]/.test(date.text ?? '');
  if (date.text && readable && date.qualifier !== 'exact' && !date.month) return date.text;

  const useWareki = context.calendar === 'wareki' && context.locale === 'ja';
  const wareki = useWareki ? toWareki(date) : null;
  const year = wareki
    ? `${wareki.era.name}${wareki.year === 1 ? '元' : wareki.year}年`
    : context.locale === 'ja'
      ? `${date.year}年`
      : String(date.year);

  const parts: string[] = [year];
  if (date.month !== undefined) {
    parts.push(
      context.locale === 'ja' ? `${date.month}月` : monthName(date.month, context.locale, date.day),
    );
  }
  if (date.day !== undefined)
    parts.push(context.locale === 'ja' ? `${date.day}日` : String(date.day));

  const body = context.locale === 'ja' ? parts.join('') : reorderDayFirst(parts);
  const wrap = qualifierWording[context.locale] ?? qualifierWording.en!;
  switch (date.qualifier) {
    case 'about':
      return wrap.about(body);
    case 'before':
      return wrap.before(body);
    case 'after':
      return wrap.after(body);
    default:
      return body;
  }
}

/** いくつかの言葉を並べる。読点は日本語だけ。 */
export const listOf = (items: string[], locale: Locale): string =>
  items.join(locale === 'ja' ? '、' : ', ');

/** 呼び名などを、その言語の引用符でくくる。 */
export function quoted(text: string, locale: Locale): string {
  if (locale === 'ja') return `「${text}」`;
  return locale === 'ru' ? `«${text}»` : `“${text}”`;
}

/** 言葉に補足を付ける。全角の括弧は日本語だけ。 */
export const withNote = (text: string, note: string, locale: Locale): string =>
  locale === 'ja' ? `${text}（${note}）` : `${text} (${note})`;

/** 入力欄の名前。「ふりがな（姓）」「Family name · Kana reading」。 */
export const partLabel = (text: string, part: string, locale: Locale): string =>
  locale === 'ja' ? `${text}（${part}）` : `${part} · ${text}`;

/** 「頃」「以前」「以降」の言い回し。言語ごとに語順も前後も変わる。 */
const qualifierWording: Record<
  string,
  { about: (v: string) => string; before: (v: string) => string; after: (v: string) => string }
> = {
  ja: {
    about: (v) => `${v}頃`,
    before: (v) => `${v}以前`,
    after: (v) => `${v}以降`,
  },
  en: {
    about: (v) => `about ${v}`,
    before: (v) => `before ${v}`,
    after: (v) => `after ${v}`,
  },
  ru: {
    about: (v) => `около ${v}`,
    before: (v) => `до ${v}`,
    after: (v) => `после ${v}`,
  },
};

/** ロシア語は、日が付くと月の形が変わる（「май 1999」と「12 мая 1999」）。 */
function monthName(month: number, locale: Locale, day?: number): string {
  const parts = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: day === undefined ? undefined : 'numeric',
    timeZone: 'UTC',
  }).formatToParts(new Date(Date.UTC(2000, month - 1, day ?? 1)));
  return parts.find((part) => part.type === 'month')?.value ?? String(month);
}

/** 英語・ロシア語は「日 月 年」の順。 */
function reorderDayFirst(parts: string[]): string {
  const [year, month, day] = parts;
  if (day && month) return `${day} ${month} ${year}`;
  if (month) return `${month} ${year}`;
  return year ?? '';
}

/** 家系図のアイコンの下に出す「1932–2008」。存命なら生年だけ。 */
export function lifeSpan(
  birthYear: number | null | undefined,
  deathYear: number | null | undefined,
  isLiving: boolean,
): string {
  if (!birthYear && !deathYear) return '';
  if (isLiving) return birthYear ? `${birthYear}–` : '';
  return `${birthYear ?? '?'}–${deathYear ?? '?'}`;
}

/** 年齢と享年。曖昧な日付のときは「およそ」を付ける。 */
export function ageLabel(
  birth: AmbiguousDate | null | undefined,
  death: AmbiguousDate | null | undefined,
  isLiving: boolean,
  context: DisplayContext,
): string | null {
  const age = calcAge(birth, isLiving ? new Date() : death);
  if (!age) return null;
  const wording = ageWording[context.locale] ?? ageWording.en!;
  const approx = age.approximate ? wording.approx : '';
  return isLiving ? wording.living(age.years, approx) : wording.died(age.years, approx);
}

const ageWording: Record<
  string,
  {
    approx: string;
    living: (years: number, approx: string) => string;
    died: (years: number, approx: string) => string;
  }
> = {
  ja: {
    approx: 'およそ',
    living: (years, approx) => `${approx}${years}歳`,
    died: (years, approx) => `享年${approx}${years}`,
  },
  en: {
    approx: 'about ',
    living: (years, approx) => `${approx}${years} years old`,
    died: (years, approx) => `died aged ${approx}${years}`,
  },
  ru: {
    approx: 'около ',
    living: (years, approx) => `${approx}${years} ${russianYears(years)}`,
    died: (years, approx) => `умер(ла) в ${approx}${years} ${russianYears(years)}`,
  },
};

/** ロシア語は数に応じて「год / года / лет」と形が変わる。 */
function russianYears(years: number): string {
  const mod100 = years % 100;
  if (mod100 >= 11 && mod100 <= 14) return 'лет';
  switch (years % 10) {
    case 1:
      return 'год';
    case 2:
    case 3:
    case 4:
      return 'года';
    default:
      return 'лет';
  }
}

export function relativeTime(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '';
  const value = new Date(iso).getTime();
  if (Number.isNaN(value)) return '';
  const diff = value - Date.now();
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 24 * 60 * 60 * 1000],
    ['month', 30 * 24 * 60 * 60 * 1000],
    ['day', 24 * 60 * 60 * 1000],
    ['hour', 60 * 60 * 1000],
    ['minute', 60 * 1000],
  ];
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return formatter.format(Math.round(diff / ms), unit);
  }
  return formatter.format(0, 'minute');
}

/** 写真がない人のアイコンに使う、名前の頭文字と落ち着いた色（要件 6章）。 */
export function initialOf(names: Partial<PersonNames>, locale: Locale): string {
  const source =
    names.given ?? names.family ?? names.givenKana ?? names.givenRomaji ?? names.calledBy ?? '';
  const first = [...displayName(names, { locale, givenOnly: true })][0] ?? [...source][0] ?? '・';
  return first.toUpperCase();
}

// 生成りの紙になじむ、彩度の低い草木染めの色だけを使う（茜・柿・黄土・若草・松・浅葱・藍・藤）。
const avatarHues = [28, 55, 85, 122, 160, 205, 255, 320];

/**
 * 写真がない人のアイコンの色。
 * 小さな丸は少しだけ色を付け、詳細パネルの大きな面はもっと薄く敷く
 * （同じ濃さで広げると、写真より色が主張してしまうため）。
 * 暗いテーマでは light-dark() で沈んだ色に切り替わる。
 */
export function avatarTone(
  id: string,
  size: 'icon' | 'panel' = 'icon',
): { background: string; color: string; dot: string } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const hue = avatarHues[hash % avatarHues.length]!;
  return {
    background:
      size === 'panel'
        ? `light-dark(oklch(0.955 0.016 ${hue}), oklch(0.25 0.022 ${hue}))`
        : `light-dark(oklch(0.905 0.032 ${hue}), oklch(0.33 0.036 ${hue}))`,
    color: `light-dark(oklch(0.4 0.062 ${hue}), oklch(0.88 0.05 ${hue}))`,
    // 家系図を遠くから見たときの点。明るい画面は染めの色、暗い画面は窓の灯りの色。
    dot: `light-dark(oklch(0.6 0.075 ${hue}), oklch(0.84 0.11 ${58 + (hash % 5) * 8}))`,
  };
}

/** その人が今いくつか（存命なら今年、故人なら没年で数える）。年だけの概算。 */
export function ageInYear(birthYear: number | null | undefined, year: number): number | null {
  if (!birthYear || year < birthYear) return null;
  return year - birthYear;
}
