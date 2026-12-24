import type { SessionUser } from '@family-tree/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { NoticeProvider } from '@/components/notices/NoticeProvider';
import { TourProvider } from '@/components/tour/TourProvider';
import { hasGpu } from '@/lib/gpu';
import { useLook } from '@/lib/look';
import { rememberSide, sideOf } from '@/lib/side';
import { CommandPaletteProvider } from './CommandPalette';
import { NavBar } from './NavBar';

/** 通信量を節約する設定の端末では、使わないかもしれないものを先に読まない。 */
function savesData(): boolean {
  return !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
}

/** 灯りの見た目では、地球儀に要るものを、画面が落ち着いてから先に読んでおく。 */
function usePreloadedMap(ready: boolean) {
  const queryClient = useQueryClient();
  const lights = useLook() === 'lights';
  useEffect(() => {
    if (!ready || !lights || savesData()) return;
    const load = () =>
      hasGpu() &&
      void import('@/components/map/preload').then(
        ({ preloadMap }) => preloadMap(queryClient),
        () => undefined,
      );
    let idle = 0;
    const timer = window.setTimeout(() => {
      // Safari には requestIdleCallback がない。
      if (typeof window.requestIdleCallback === 'function')
        idle = window.requestIdleCallback(load, { timeout: 4000 });
      else load();
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [ready, lights, queryClient]);
}

/** ログイン後の画面すべてに共通する枠。移動の棒と、どこからでも開ける検索と、知らせ（#31）。 */
export function AppShell({ me, children }: { me: SessionUser; children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  // 選ぶ画面では読まない（扉の動きを止めないように。ゲームへ行く人には要らない）。
  usePreloadedMap(sideOf(path) === 'family');
  // 次に開き直したときに直接入れるよう、いま使っている側を覚える。
  useEffect(() => {
    const side = sideOf(path);
    if (side) rememberSide(side);
  }, [path]);
  return (
    <CommandPaletteProvider me={me}>
      <TourProvider me={me}>
        <NoticeProvider>
          {path !== '/start' && <NavBar />}
          {children}
        </NoticeProvider>
      </TourProvider>
    </CommandPaletteProvider>
  );
}
