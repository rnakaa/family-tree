import type { Locale } from './enums-core.js';

/**
 * 名前の表記と表示（要件 6章「名前」）。zodに依存しない。
 * 1人が複数の表記を持てる（漢字・かな・ローマ字・他言語）。
 */
export interface NameVariant {
  /** 表記の種類。`kanji` `kana` `romaji` か、言語コード（`en` `ru` など）。 */
  script: string;
  family?: string;
  given?: string;
  /** 未指定なら script から推定する。 */
  order?: 'family-first' | 'given-first';
}

export interface PersonNames {
  family?: string | null;
  given?: string | null;
  familyKana?: string | null;
  givenKana?: string | null;
  familyRomaji?: string | null;
  givenRomaji?: string | null;
  /** 旧姓（複数の改姓に対応）。 */
  formerFamilyNames: string[];
  /** 別名・あだ名。 */
  aliases: string[];
  /** 家族からの呼ばれ方（「キヨおばあちゃん」など）。 */
  calledBy?: string | null;
  /** 戒名。 */
  posthumousName?: string | null;
  /** 他言語での表記。 */
  variants: NameVariant[];
}

/** 言語ごとの既定の姓名順。 */
function defaultOrder(locale: Locale): 'family-first' | 'given-first' {
  return locale === 'ja' ? 'family-first' : 'given-first';
}

function join(
  family: string | null | undefined,
  given: string | null | undefined,
  order: 'family-first' | 'given-first',
  separator: string,
): string {
  const parts = order === 'family-first' ? [family, given] : [given, family];
  return parts.filter((p): p is string => !!p && p.length > 0).join(separator);
}

export interface DisplayNameOptions {
  locale?: Locale;
  /** 姓を省いて名だけ（家系図の狭いラベル用）。 */
  givenOnly?: boolean;
}

/**
 * 表示用の氏名。表示言語に合う表記がなければ主表記へ落とす。
 * どの表記もなければ空文字を返すので、呼び出し側で「名前未設定」を出す。
 */
export function displayName(names: Partial<PersonNames>, options: DisplayNameOptions = {}): string {
  const locale = options.locale ?? 'ja';
  const order = defaultOrder(locale);

  if (options.givenOnly) {
    if (locale !== 'ja') {
      const variant = findVariant(names, locale);
      if (variant?.given) return variant.given;
      if (names.givenRomaji) return names.givenRomaji;
    }
    return names.given ?? names.givenKana ?? names.givenRomaji ?? displayName(names, { locale });
  }

  if (locale !== 'ja') {
    const variant = findVariant(names, locale);
    if (variant) {
      const joined = join(variant.family, variant.given, variant.order ?? order, ' ');
      if (joined) return joined;
    }
    const romaji = join(names.familyRomaji, names.givenRomaji, order, ' ');
    if (romaji) return romaji;
  }

  const primary = join(names.family, names.given, order, ' ');
  if (primary) return primary;
  const kana = join(names.familyKana, names.givenKana, order, ' ');
  if (kana) return kana;
  return join(names.familyRomaji, names.givenRomaji, order, ' ');
}

function findVariant(names: Partial<PersonNames>, locale: Locale): NameVariant | undefined {
  const variants = names.variants ?? [];
  return (
    variants.find((v) => v.script === locale) ??
    (locale === 'en' ? variants.find((v) => v.script === 'romaji') : undefined)
  );
}

/**
 * 検索用の正規化キー。ひらがな・カタカナ・全角英数の差と旧姓を吸収する
 * （要件 6章「名前検索（ひらがな・ローマ字・旧姓でもヒット）」）。
 */
export function searchKeys(names: Partial<PersonNames>): string[] {
  const raw = [
    join(names.family, names.given, 'family-first', ''),
    join(names.familyKana, names.givenKana, 'family-first', ''),
    join(names.familyRomaji, names.givenRomaji, 'family-first', ' '),
    join(names.givenRomaji, names.familyRomaji, 'given-first', ' '),
    names.family,
    names.given,
    names.familyKana,
    names.givenKana,
    names.calledBy,
    names.posthumousName,
    ...(names.formerFamilyNames ?? []),
    ...(names.aliases ?? []),
    ...(names.variants ?? []).flatMap((v) => [
      v.family,
      v.given,
      join(v.family, v.given, v.order ?? 'given-first', ' '),
    ]),
  ];
  const keys = new Set<string>();
  for (const value of raw) {
    const normalized = normalizeForSearch(value);
    if (normalized) keys.add(normalized);
  }
  return [...keys];
}

/** カタカナ→ひらがな、全角→半角、小文字化、空白除去。 */
export function normalizeForSearch(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s　・.,-]/g, '');
}
