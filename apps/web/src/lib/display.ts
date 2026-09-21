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
  if (date.text && date.qualifier !== 'exact' && !date.month) return date.text;

  const useWareki = context.calendar === 'wareki' && context.locale === 'ja';
  const wareki = useWareki ? toWareki(date) : null;
  const year = wareki
    ? `${wareki.era.name}${wareki.year === 1 ? '元' : wareki.year}年`
    : context.locale === 'ja'
      ? `${date.year}年`
      : String(date.year);

  const parts: string[] = [year];
  if (date.month !== undefined) {
    parts.push(context.locale === 'ja' ? `${date.month}月` : monthName(date.month, context.locale));
  }
  if (date.day !== undefined)
    parts.push(context.locale === 'ja' ? `${date.day}日` : String(date.day));

  const body = context.locale === 'ja' ? parts.join('') : reorderForEnglish(parts);
  switch (date.qualifier) {
    case 'about':
      return context.locale === 'ja' ? `${body}頃` : `about ${body}`;
    case 'before':
      return context.locale === 'ja' ? `${body}以前` : `before ${body}`;
    case 'after':
      return context.locale === 'ja' ? `${body}以降` : `after ${body}`;
    default:
      return body;
  }
}

function monthName(month: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, month - 1, 1)),
  );
}

function reorderForEnglish(parts: string[]): string {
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
  const approx = age.approximate ? (context.locale === 'ja' ? 'およそ' : 'about ') : '';
  if (isLiving) {
    return context.locale === 'ja' ? `${approx}${age.years}歳` : `${approx}${age.years} years old`;
  }
  return context.locale === 'ja' ? `享年${approx}${age.years}` : `died aged ${approx}${age.years}`;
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

// 生成りの紙になじむ、彩度の低い土の色だけを使う。
const avatarHues = [42, 66, 96, 128, 152, 196, 228, 268];

export function avatarTone(id: string): { background: string; color: string } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const hue = avatarHues[hash % avatarHues.length]!;
  return {
    background: `oklch(0.93 0.018 ${hue})`,
    color: `oklch(0.44 0.035 ${hue})`,
  };
}
