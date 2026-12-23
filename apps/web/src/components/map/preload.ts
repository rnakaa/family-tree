import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { loadNightWorld } from './night-globe';

/** 地図を開く前に、手のあいたときに読んでおくもの。開いた瞬間から、灯りがなめらかに広がるように。 */
export function preloadMap(queryClient: QueryClient): void {
  loadNightWorld().catch(() => undefined);
  void import('@/routes/MapPage');
  void queryClient.prefetchQuery({
    queryKey: ['place-map'],
    queryFn: api.placeMap,
    staleTime: 60_000,
  });
}
