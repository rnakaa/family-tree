/**
 * 季節と誕生日の飾り（rnakaa/family-tree#10）。
 * 日付の境目は画面の時計に任せず、サーバーが日本時間で決めて返す。
 */

import type { WorldEffect } from './effects.js';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface Birthday {
  personId: string;
  name: string;
  /** その人のアカウント（アバターに王冠をのせる）。なければ null。 */
  userId: string | null;
}

export interface PlazaDecor {
  /** 日本時間の日付（'YYYY-MM-DD'）。 */
  date: string;
  season: Season;
  /** お正月（1月1〜3日）。 */
  newYear: boolean;
  /** 夕方から夜（ほたるが飛ぶ）。 */
  evening: boolean;
  birthdays: Birthday[];
  /**
   * いまひろば全体にかかっている効き目（景色チケット・お天気玉、#28）。
   * 景色なら、season と evening はもう差しかえてある。
   */
  effect?: WorldEffect | null;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function jstParts(now: Date): { year: number; month: number; day: number; hour: number } {
  const shifted = new Date(now.getTime() + JST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

/** 3〜5月が春、6〜8月が夏、9〜11月が秋、12〜2月が冬。 */
export function seasonOf(month: number): Season {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export function isNewYear(month: number, day: number): boolean {
  return month === 1 && day <= 3;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 誕生日を調べる人（家系図に登録された人）。 */
export interface BirthdayCandidate {
  personId: string;
  name: string;
  userId: string | null;
  birthDate: { month?: number; day?: number } | null;
  isLiving: boolean;
  /** 亡くなった日（わかっていれば）。あれば、生きているとは扱わない。 */
  deathDate: unknown | null;
}

/**
 * その日が誕生日の、生きている人。亡くなった方の誕生日には反応しない。
 * 2月29日生まれの人は、うるう年でない年は2月28日に祝う。
 */
export function birthdaysOn(
  candidates: BirthdayCandidate[],
  date: { year: number; month: number; day: number },
): Birthday[] {
  return candidates
    .filter((person) => {
      if (!person.isLiving || person.deathDate) return false;
      const birth = person.birthDate;
      if (!birth?.month || !birth.day) return false;
      if (birth.month !== date.month) return false;
      if (birth.day === date.day) return true;
      return birth.month === 2 && birth.day === 29 && date.day === 28 && !isLeapYear(date.year);
    })
    .map(({ personId, name, userId }) => ({ personId, name, userId }));
}

export function decorFor(now: Date, candidates: BirthdayCandidate[]): PlazaDecor {
  const { year, month, day, hour } = jstParts(now);
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    season: seasonOf(month),
    newYear: isNewYear(month, day),
    evening: hour >= 17 || hour < 4,
    birthdays: birthdaysOn(candidates, { year, month, day }),
  };
}

/**
 * 開発用：'YYYY-MM-DD'（と、あれば 'THH'、'THH:MM'、'THH:MM:SS'）の日付を、
 * 日本時間のその日のその時刻にする（花火のカウントダウンを試すときは、秒まで、#40）。
 * 形がおかしければ null。
 */
export function parseDecorDate(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2})(?::(\d{2})(?::(\d{2}))?)?)?$/.exec(text);
  if (!match) return null;
  const [, y, m, d, h, min, sec] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const hour = h === undefined ? 12 : Number(h);
  const minute = min === undefined ? 0 : Number(min);
  const second = sec === undefined ? 0 : Number(sec);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const utc = Date.UTC(year, month - 1, day, hour, minute, second) - JST_OFFSET_MS;
  const check = jstParts(new Date(utc));
  if (check.month !== month || check.day !== day) return null;
  return new Date(utc);
}
