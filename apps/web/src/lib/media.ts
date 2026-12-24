import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** 画面の幅などに合わせて描き分ける。サーバーでは描かないので初期値はその場で測る。 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** スマホの幅かどうか（スマホは下から出るシート、PCは右側のパネル）。 */
export function useCompact(): boolean {
  return useMediaQuery('(max-width: 767px)');
}

/** <html> に付けた印（テーマ・動き）についていく。色と同じコマで描き直すので、ちぐはぐな瞬間がない。 */
function useRootFlag(name: 'theme' | 'motion', value: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const observer = new MutationObserver(changed);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: [`data-${name}`],
      });
      return () => observer.disconnect();
    },
    [name],
  );
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset[name] === value);
}

/** 動きを減らすか（端末の設定と、このアプリの「動きの演出」の設定から決まる）。 */
export function useReducedMotion(): boolean {
  return useRootFlag('motion', 'reduce');
}

/** いまのテーマが暗いか（切り替えにもついていく）。ひろばと花壇は、暗いテーマで夜になる。 */
export function useDarkTheme(): boolean {
  return useRootFlag('theme', 'dark');
}
