import type { SessionUser } from '@family-tree/shared';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { HintProvider } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { applyAccentColor } from '@/lib/display-settings';
import { InvitePage } from '@/routes/InvitePage';
import { LoginPage } from '@/routes/LoginPage';
import { ResetPasswordPage } from '@/routes/ResetPasswordPage';
import { TreePage } from '@/routes/TreePage';

// 設定画面は最初の表示には要らないので、開いたときに読み込む。
const SettingsPage = lazy(() =>
  import('@/routes/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
// 年表と地図も、開いたときに読み込む。地図の描画ライブラリは大きいので、
// 家系図しか見ない人には一切届かないようにしておく。
const TimelinePage = lazy(() =>
  import('@/routes/TimelinePage').then((module) => ({ default: module.TimelinePage })),
);
const MapPage = lazy(() =>
  import('@/routes/MapPage').then((module) => ({ default: module.MapPage })),
);

export interface RouterContext {
  queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <HintProvider delayDuration={350}>
      <Outlet />
    </HintProvider>
  ),
});

/** すべてのページはログインが必要（要件 1章）。入口でセッションを確かめる。 */
async function requireSession(context: RouterContext): Promise<SessionUser> {
  const me = await context.queryClient
    .ensureQueryData({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 })
    .catch(() => null);
  if (!me) throw redirect({ to: '/login' });
  // 一族ごとのアクセント色を当てる。
  void context.queryClient
    .ensureQueryData({ queryKey: ['settings'], queryFn: api.settings, staleTime: 5 * 60_000 })
    .then((settings) => applyAccentColor(settings?.accentColor))
    .catch(() => undefined);
  return me;
}

const treeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  // 年表や地図から「この人」を開けるようにする。
  validateSearch: (search: Record<string, unknown>) => ({
    person: typeof search.person === 'string' ? search.person : undefined,
  }),
  beforeLoad: ({ context }) => requireSession(context),
  component: function Tree() {
    const me = treeRoute.useRouteContext();
    const { person } = treeRoute.useSearch();
    return <TreePage me={me} focusPersonId={person ?? null} />;
  },
});

const timelineRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/timeline',
  beforeLoad: ({ context }) => requireSession(context),
  component: function Timeline() {
    return (
      <Suspense fallback={null}>
        <TimelinePage />
      </Suspense>
    );
  },
});

const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/map',
  beforeLoad: ({ context }) => requireSession(context),
  component: function MapView() {
    return (
      <Suspense fallback={null}>
        <MapPage />
      </Suspense>
    );
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  beforeLoad: ({ context }) => requireSession(context),
  component: function Settings() {
    const me = settingsRoute.useRouteContext();
    return (
      <Suspense fallback={null}>
        <SettingsPage me={me} />
      </Suspense>
    );
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});

const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : undefined,
  }),
  component: ResetPasswordPage,
});

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$token',
  component: InvitePage,
});

const routeTree = rootRoute.addChildren([
  treeRoute,
  timelineRoute,
  mapRoute,
  settingsRoute,
  loginRoute,
  resetRoute,
  inviteRoute,
]);

export function buildRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    defaultPendingMs: 200,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof buildRouter>;
  }
}
