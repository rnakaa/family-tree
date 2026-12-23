/** 「あとで」を押したツアー。このタブを閉じるまでは、ひとりでに出さない。 */
const LATER_KEY = 'family-tree.tour-later';

export function laterTours(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(LATER_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function rememberLater(tourId: string): void {
  try {
    sessionStorage.setItem(LATER_KEY, JSON.stringify([...new Set([...laterTours(), tourId])]));
  } catch {
    // 覚えられなくても、閉じることはできる。
  }
}

export function forgetLater(tourId: string): void {
  try {
    sessionStorage.setItem(
      LATER_KEY,
      JSON.stringify(laterTours().filter((candidate) => candidate !== tourId)),
    );
  } catch {
    // 覚えられなくても、案内はできる。
  }
}
