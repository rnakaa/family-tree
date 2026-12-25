import type { SessionUser } from '@family-tree/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { NoticeProvider } from '@/components/notices/NoticeProvider';
import { ClaimSelfProvider } from '@/components/self/ClaimSelfProvider';
import { TourProvider } from '@/components/tour/TourProvider';
import { rememberSide, sideOf } from '@/lib/side';
import { CommandPaletteProvider } from './CommandPalette';
import { NavBar } from './NavBar';

/** 通信量を節約する設定の端末では、使わないかもしれないものを先に読まない。 */
function savesData(): boolean {
  return !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
}

/** 地球儀に要るものを、画面が落ち着いてから先に読んでおく。 */
function usePreloadedMap(ready: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!ready || savesData()) return;
    const load = () =>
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
  }, [ready, queryClient]);
}

/** ログイン後の画面すべてに共通する枠。移動の棒と、どこからでも開ける検索と、知らせ（#31）。 */
export function AppShell({ me, children }: { me: SessionUser; children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  // ゲームの側にいる人には要らないので、読まない。
  usePreloadedMap(sideOf(path) === 'family');
  // 次に開き直したときに直接入れるよう、いま使っている側を覚える。
  useEffect(() => {
    const side = sideOf(path);
    if (side) rememberSide(side);
  }, [path]);
  return (
    <CommandPaletteProvider me={me}>
      <ClaimSelfProvider me={me}>
        <TourProvider me={me}>
          <NoticeProvider>
            <NavBar />
            {children}
          </NoticeProvider>
        </TourProvider>
      </ClaimSelfProvider>
    </CommandPaletteProvider>
  );
}
