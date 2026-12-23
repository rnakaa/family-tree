import { useEffect, useState } from 'react';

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

/** <html> に付けた印（テーマ・動き）についていく。 */
function useRootFlag(name: 'theme' | 'motion', value: string): boolean {
  const [on, setOn] = useState(() => document.documentElement.dataset[name] === value);
  useEffect(() => {
    const read = () => setOn(document.documentElement.dataset[name] === value);
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [`data-${name}`],
    });
    return () => observer.disconnect();
  }, [name, value]);
  return on;
}

/** 動きを減らすか（端末の設定と、このアプリの「動きの演出」の設定から決まる）。 */
export function useReducedMotion(): boolean {
  return useRootFlag('motion', 'reduce');
}

/** いまのテーマが暗いか（切り替えにもついていく）。ひろばと花壇は、暗いテーマで夜になる。 */
export function useDarkTheme(): boolean {
  return useRootFlag('theme', 'dark');
}
