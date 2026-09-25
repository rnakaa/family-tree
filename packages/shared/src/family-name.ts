import type { Locale } from './enums-core.js';

/** 一族の名前をまだ決めていないときの名前（DBと環境変数の既定値）。 */
export const DEFAULT_FAMILY_NAME = 'わたしたちの家系図';

const defaultFamilyNames: Record<Locale, string> = {
  ja: DEFAULT_FAMILY_NAME,
  en: 'Our Family Tree',
  ru: 'Наше семейное древо',
};

/**
 * 画面やメールに出す一族の名前（rnakaa/family-tree#16）。
 * まだ決めていない（既定のまま）なら、その言語の既定の名前にする。
 * 家族が決めた名前は、どの言語でもそのまま出す（付けた名前なので訳さない）。
 */
export function familyNameFor(stored: string | null | undefined, locale: Locale): string {
  const name = stored?.trim();
  if (!name || name === DEFAULT_FAMILY_NAME) return defaultFamilyNames[locale];
  return name;
}
