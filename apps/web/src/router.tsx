import type { SessionUser } from '@family-tree/shared';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { lazy, Suspense, useLayoutEffect } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { PageError } from '@/components/shell/PageError';
import { PageFallback } from '@/components/shell/PageShell';
import { HintProvider } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { applyAccentColor, mapNight } from '@/lib/display-settings';
import { syncLocale } from '@/lib/locale-sync';
import { rememberSide, resumeAt, returnTarget } from '@/lib/side';
import { InvitePage } from '@/routes/InvitePage';
import { JoinPage } from '@/routes/JoinPage';
import { LoginPage } from '@/routes/LoginPage';
import { NotFoundPage } from '@/routes/NotFoundPage';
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
const PeoplePage = lazy(() =>
  import('@/routes/PeoplePage').then((module) => ({ default: module.PeoplePage })),
);
const MapPage = lazy(() =>
  import('@/routes/MapPage').then((module) => ({ default: module.MapPage })),
);
// 立体の家系図（試作）。three.js を使うので、開いた人にだけ届ける。
const Tree3DPage = lazy(() =>
  import('@/routes/Tree3DPage').then((module) => ({ default: module.Tree3DPage })),
);
// ひろばは3Dの描画ライブラリ（three.js）を使うので、開いた人にだけ届ける。
const PlazaPage = lazy(() =>
  import('@/routes/PlazaPage').then((module) => ({ default: module.PlazaPage })),
);
const AvatarEditorPage = lazy(() =>
  import('@/routes/AvatarEditorPage').then((module) => ({ default: module.AvatarEditorPage })),
);
const AchievementsPage = lazy(() =>
  import('@/routes/AchievementsPage').then((module) => ({ default: module.AchievementsPage })),
);
const GardenPage = lazy(() =>
  import('@/routes/GardenPage').then((module) => ({ default: module.GardenPage })),
);
const DeepLinePage = lazy(() =>
  import('@/routes/DeepLinePage').then((module) => ({ default: module.DeepLinePage })),
);
const GamesPage = lazy(() =>
  import('@/routes/GamesPage').then((module) => ({ default: module.GamesPage })),
);
const PlazaLayout = lazy(() =>
  import('@/routes/PlazaLayout').then((module) => ({ default: module.PlazaLayout })),
);
const RoomPage = lazy(() =>
  import('@/routes/RoomPage').then((module) => ({ default: module.RoomPage })),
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
async function requireSession(context: RouterContext, href: string): Promise<SessionUser> {
  const me = await context.queryClient
    .ensureQueryData({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 })
    .catch(() => null);
  if (!me) throw redirect({ to: '/login', search: { to: returnTarget(href) } });
  // アカウントの言語を、いま見ている画面の言語にそろえる（メールやクイズの言語に使う）。
  syncLocale(me, context.queryClient);
  // 一族ごとのアクセント色を当てる。
  void context.queryClient
    .ensureQueryData({ queryKey: ['settings'], queryFn: api.settings, staleTime: 5 * 60_000 })
    .then((settings) => applyAccentColor(settings?.accentColor))
    .catch(() => undefined);
  return me;
}

/** ログイン後の画面の共通の枠（ナビゲーションと検索）。 */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: async ({ context, location }) => ({
    me: await requireSession(context, location.href),
  }),
  component: function AppLayout() {
    const { me } = appRoute.useRouteContext();
    return (
      <AppShell me={me}>
        <Outlet />
      </AppShell>
    );
  },
});

/** アプリを開いてから、まだどの画面も出していないか。 */
let cold = true;

/** 前にあった「選ぶ画面」。古いリンクから来た人は、家系図へ移す。 */
const startRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/start',
  beforeLoad: ({ cause }) => {
    // 前にゲームの側にいても、ここからは家系図を開く。
    if (cause !== 'preload') rememberSide('family');
    throw redirect({ to: '/', search: { person: undefined }, replace: true });
  },
});

const treeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  // 年表や地図から「この人」を開けるようにする。
  validateSearch: (search: Record<string, unknown>) => ({
    person: typeof search.person === 'string' ? search.person : undefined,
  }),
  // アプリを開き直したときは、前に使っていた側へ直接入る。中での移動や、人物へのリンクはそのまま。
  beforeLoad: ({ search, cause }) => {
    if (cause === 'preload' || search.person || !cold) return;
    const to = resumeAt();
    if (to) throw redirect({ to, replace: true });
  },
  component: function Tree() {
    const { me } = treeRoute.useRouteContext();
    const { person } = treeRoute.useSearch();
    return <TreePage me={me} focusPersonId={person ?? null} />;
  },
});

const tree3dRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/tree-3d',
  component: () => (
    <Suspense fallback={<PageFallback />}>
      <Tree3DPage />
    </Suspense>
  ),
});

const timelineRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timeline',
  component: function Timeline() {
    const { me } = timelineRoute.useRouteContext();
    return (
      <Suspense fallback={<PageFallback />}>
        <TimelinePage me={me} />
      </Suspense>
    );
  },
});

/** 人物の一覧。 */
const peopleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people',
  component: function People() {
    const { me } = peopleRoute.useRouteContext();
    return (
      <Suspense fallback={<PageFallback />}>
        <PeoplePage me={me} />
      </Suspense>
    );
  },
});

const mapRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/map',
  component: function MapView() {
    // 画面が入れ替わるのと同じ瞬間に明暗も替えるので、白や黒がちらつかない。
    useLayoutEffect(() => {
      mapNight(true);
      return () => mapNight(false);
    }, []);
    return (
      <Suspense fallback={<PageFallback />}>
        <MapPage />
      </Suspense>
    );
  },
});

/**
 * ひろば・アバター作り・ゲームの部屋は、同じ枠（1本の接続）の中で移る。
 * 部屋から戻っても接続が切れず、招待はどこにいても届く。
 */
const plazaLayoutRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plaza',
  component: function Plaza() {
    return (
      <Suspense fallback={<PageFallback />}>
        <PlazaLayout />
      </Suspense>
    );
  },
});

const plazaRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: '/',
  // 開発用：?date=2026-04-05 で、その日の季節と誕生日の飾りを見る。
  validateSearch: (search: Record<string, unknown>): { date?: string } =>
    typeof search.date === 'string' ? { date: search.date } : {},
  component: function PlazaScene() {
    const { me } = plazaRoute.useRouteContext();
    const { date } = plazaRoute.useSearch();
    return (
      <Suspense fallback={<PageFallback />}>
        <PlazaPage me={me} dateOverride={date} />
      </Suspense>
    );
  },
});

const avatarRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: 'avatar',
  component: function AvatarEditor() {
    return (
      <Suspense fallback={<PageFallback />}>
        <AvatarEditorPage />
      </Suspense>
    );
  },
});

/** ひろばの実績（#29）。 */
const achievementsRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: 'achievements',
  component: function Achievements() {
    const { me } = achievementsRoute.useRouteContext();
    return (
      <Suspense fallback={<PageFallback />}>
        <AchievementsPage me={me} />
      </Suspense>
    );
  },
});

/** みんなの花壇（#45）。開発用に ?date=2026-04-05 で、その日の花壇を見る（本番では使われない）。 */
const gardenRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: 'garden',
  validateSearch: (search: Record<string, unknown>): { date?: string } =>
    typeof search.date === 'string' ? { date: search.date } : {},
  component: function Garden() {
    const { date } = gardenRoute.useSearch();
    return (
      <Suspense fallback={<PageFallback />}>
        <GardenPage dateOverride={date} />
      </Suspense>
    );
  },
});

/** ゲームの部屋の一覧。ひろばを歩かなくても、ここから部屋に入れる。 */
const gamesRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: 'games',
  component: function Games() {
    return (
      <Suspense fallback={<PageFallback />}>
        <GamesPage />
      </Suspense>
    );
  },
});

/** 灯台の先の、1人の釣りゲーム「ディープライン」（#61）。 */
const deepLineRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: 'deep-line',
  component: function DeepLine() {
    return (
      <Suspense fallback={<PageFallback />}>
        <DeepLinePage />
      </Suspense>
    );
  },
});

const roomRoute = createRoute({
  getParentRoute: () => plazaLayoutRoute,
  path: '$game/$roomId',
  component: function Room() {
    const { game, roomId } = roomRoute.useParams();
    return (
      <Suspense fallback={<PageFallback />}>
        <RoomPage game={game} roomId={roomId} />
      </Suspense>
    );
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings',
  component: function Settings() {
    const { me } = settingsRoute.useRouteContext();
    return (
      <Suspense fallback={<PageFallback />}>
        <SettingsPage me={me} />
      </Suspense>
    );
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  // ログインしたら戻る画面。
  validateSearch: (search: Record<string, unknown>): { to?: string } => {
    const to = returnTarget(search.to);
    return to ? { to } : {};
  },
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

/** 家族の合言葉での登録。 */
const joinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/join',
  component: JoinPage,
});

const routeTree = rootRoute.addChildren([
  appRoute.addChildren([
    startRoute,
    treeRoute,
    tree3dRoute,
    timelineRoute,
    mapRoute,
    peopleRoute,
    plazaLayoutRoute.addChildren([
      plazaRoute,
      avatarRoute,
      achievementsRoute,
      gardenRoute,
      gamesRoute,
      deepLineRoute,
      roomRoute,
    ]),
    settingsRoute,
  ]),
  loginRoute,
  resetRoute,
  inviteRoute,
  joinRoute,
]);

export function buildRouter(queryClient: QueryClient) {
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    defaultNotFoundComponent: NotFoundPage,
    defaultErrorComponent: PageError,
    defaultPendingMs: 200,
    // ページを移るとき、中身だけがふわっと入れ替わる（対応ブラウザだけ）。
    defaultViewTransition: true,
  });
  router.subscribe('onResolved', ({ toLocation }) => {
    cold = false;
    // 地図を直接開いて、ログイン画面などへ移されたときは、地図の夜を解く。
    if (toLocation.pathname.replace(/\/$/, '') !== '/map') mapNight(false);
  });
  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof buildRouter>;
  }
}
