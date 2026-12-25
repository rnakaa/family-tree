import { useEffect, useState } from 'react';

const KEY = 'family-tree.drafts';
const current = new Map<string, string>();

function stored(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/**
 * 言語を切り替えると画面を読み直すので、書きかけの文字を持ち越す。
 * パスワードには使わない（端末に残さないため）。
 */
export function saveDrafts(): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(current)));
  } catch {
    // 持ち越せなくても、言語は切り替わる。
  }
}

export function useDraft(name: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => stored()[name] ?? '');
  useEffect(() => {
    // 持ち越しは1回だけ。読み終えたら、端末から消す。
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // 消せなくても困らない。
    }
  }, []);
  useEffect(() => {
    current.set(name, value);
    return () => {
      current.delete(name);
    };
  }, [name, value]);
  return [value, setValue];
}
