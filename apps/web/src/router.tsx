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
  beforeLoad: ({ context }) => requireSession(context),
  component: function Tree() {
    const me = treeRoute.useRouteContext();
    return <TreePage me={me} />;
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
