import type { Locale } from '@family-tree/shared';
import type { LocalizedText } from './errors.js';

/** 名前が1つも入っていない人の代わりの表示。画面の翻訳（unnamed）にそろえる。 */
export const unnamedText: LocalizedText = {
  ja: '（名前未設定）',
  en: '(No name yet)',
  ru: '(Без имени)',
};

/** ロシア語の「年」の形（1 год、2 года、5 лет、21 год…）。 */
export function ruYears(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'год';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'года';
  return 'лет';
}

export function unnamed(locale: Locale): string {
  return unnamedText[locale];
}
