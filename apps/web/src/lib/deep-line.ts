import { useQuery } from '@tanstack/react-query';
import { getLocale } from '@/paraglide/runtime.js';
import { api } from './api';

/**
 * ディープライン（Godot の Web 書き出し、#61）を開く URL。1人の釣りと、潜水艇（mode=subdive）で使う。
 * 道具を全部持つアカウント（デモ用）には gear=max を付ける。設定を読み終わるまでは null
 * （読めなかったときは、ふつうの道具で開く）。
 */
export function useDeepLineSrc(mode?: 'subdive'): string | null {
  const settings = useQuery({
    queryKey: ['plaza-deep-line'],
    queryFn: api.deepLine,
    staleTime: 60_000,
    retry: false,
  });
  if (settings.isPending) return null;
  const params = new URLSearchParams({ lang: getLocale() });
  if (mode) params.set('mode', mode);
  if (settings.data?.fullGear) params.set('gear', 'max');
  return `/games/deep-line/index.html?${params}`;
}

/**
 * ゲームの本体が置いてあるか。本体は git に入れず、書き出して置くので、ない環境もある。
 * 調べ終わるまで（と、調べられなかったとき）は null。
 */
export function useDeepLineReady(): boolean | null {
  const built = useQuery({
    queryKey: ['deep-line-build'],
    queryFn: async () => {
      const response = await fetch('/games/deep-line/index.html');
      // ないときに、アプリの最初の画面が代わりに返ることがあるので、中身も見る。
      return response.ok && /godot|new Engine/i.test(await response.text());
    },
    staleTime: 60_000,
    retry: false,
  });
  return built.data ?? null;
}
