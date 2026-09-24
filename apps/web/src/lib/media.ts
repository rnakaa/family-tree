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

export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
