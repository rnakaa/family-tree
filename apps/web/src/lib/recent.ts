/**
 * 最近開いた人。検索を開いたとき、何も打たなくてもすぐ戻れるようにする。
 * この端末の中だけに持つ（ほかの人には見えない）。
 */
const KEY = 'family-tree.recent-people';
const LIMIT = 6;

export function recentPeople(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberPerson(personId: string): void {
  try {
    const next = [personId, ...recentPeople().filter((id) => id !== personId)].slice(0, LIMIT);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 保存できなくても困らない。
  }
}
