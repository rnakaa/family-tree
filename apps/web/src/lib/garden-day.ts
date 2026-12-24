import { getLocale } from '@/paraglide/runtime.js';

/** 'YYYY-MM-DD'（日本時間の日）を、その言語の短い日付にする。 */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(getLocale(), {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
}
