import { useSyncExternalStore } from 'react';

/**
 * 扉ページと地図の見た目（試作）。
 * lights＝灯りの演出、classic＝いままでの見た目。見比べられるように、いつでも切り替えられる。
 * URL に `?look=lights` か `?look=classic` を付けて開いても選べる。
 */
export type Look = 'lights' | 'classic';

const KEY = 'family-tree.look';

const isLook = (value: unknown): value is Look => value === 'lights' || value === 'classic';

function read(): Look {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('look');
    if (isLook(fromUrl)) {
      localStorage.setItem(KEY, fromUrl);
      return fromUrl;
    }
    const saved = localStorage.getItem(KEY);
    if (isLook(saved)) return saved;
  } catch {
    // 読めなくても、試作の見た目で開く。
  }
  return 'lights';
}

let current: Look | null = null;
const listeners = new Set<() => void>();

function getLook(): Look {
  current ??= read();
  return current;
}

export function setLook(next: Look): void {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // 保存できなくても、その場の表示は変える。
  }
  for (const listener of listeners) listener();
}

export function useLook(): Look {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getLook);
}
