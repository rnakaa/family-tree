import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';

/**
 * 保存していない書きかけの見張り。
 * 編集画面は欄ごとに保存するので、書きかけのまま閉じると黙って消えてしまう。
 * 欄ごとに「書きかけがある」と知らせてもらい、閉じる前にたずねる。
 */
export interface UnsavedTracker {
  mark: (id: string, dirty: boolean) => void;
  /** `except` 以外に書きかけがあるか。 */
  any: (except?: string) => boolean;
}

const UnsavedContext = createContext<UnsavedTracker | null>(null);

export function useUnsavedTracker(onChange: (dirty: boolean) => void): UnsavedTracker {
  const ids = useRef(new Set<string>());
  const notify = useRef(onChange);
  notify.current = onChange;
  return useMemo(
    () => ({
      mark: (id, dirty) => {
        if (dirty) ids.current.add(id);
        else ids.current.delete(id);
        notify.current(ids.current.size > 0);
      },
      any: (except) => [...ids.current].some((id) => id !== except),
    }),
    [],
  );
}

export function UnsavedProvider({
  tracker,
  children,
}: {
  tracker: UnsavedTracker;
  children: ReactNode;
}) {
  return <UnsavedContext.Provider value={tracker}>{children}</UnsavedContext.Provider>;
}

/** この欄に書きかけがあることを知らせる。欄が消えたら取り下げる。 */
export function useUnsaved(id: string, dirty: boolean): UnsavedTracker | null {
  const tracker = useContext(UnsavedContext);
  useEffect(() => {
    tracker?.mark(id, dirty);
    return () => tracker?.mark(id, false);
  }, [tracker, id, dirty]);
  return tracker;
}
