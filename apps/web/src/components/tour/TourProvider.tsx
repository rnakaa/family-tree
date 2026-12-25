import type { SessionUser } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useClaimSelf } from '@/components/self/ClaimSelfProvider';
import { api } from '@/lib/api';
import { getDisplaySettings, holdNight, setDisplaySettings } from '@/lib/display-settings';
import { PlazaInvitation, ThemeQuestion } from './FirstNight';
import { FIRST_THEME, inFirstNight, nextQuestion } from './first-night';
import { forgetLater, laterTours, rememberLater } from './later';
import { TourOverlay } from './TourOverlay';
import { type Tour, tourContext, tours, welcomeTour } from './tours';

interface TourApi {
  /** 最初から案内する（設定の「案内をもう一度見る」）。 */
  restart: (tourId: string) => void;
  /** いま案内しているか。 */
  active: boolean;
  /** いまの手順が、開いている人物のページを閉じてほしいか（ナビを指すとき）。 */
  closePerson: boolean;
}

const TourContext = createContext<TourApi>({
  restart: () => undefined,
  active: false,
  closePerson: false,
});

/** その画面（か、その中の画面）に着いたか。「/」は、家系図の画面だけ。 */
function arrived(path: string, to: string): boolean {
  return path === to || (to !== '/' && path.startsWith(`${to}/`));
}

export function useTour(): TourApi {
  return useContext(TourContext);
}

/**
 * 案内ツアー（rnakaa/family-tree#18）。
 * まだ見ていない人には、ひとりでに始める。進み具合はサーバーに覚えるので、
 * 途中で閉じても、次に開いたとき（別の端末でも）続きから案内する。
 */
export function TourProvider({ me, children }: { me: SessionUser; children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const context = useMemo(() => tourContext(me), [me]);
  const claim = useClaimSelf();
  const [active, setActive] = useState<{ tour: Tour; index: number } | null>(null);
  // このタブで終えた・やめたツアー。保存の知らせが前後しても、もう一度ひとりでに始めない。
  const closed = useRef(new Set<string>());

  const progress = useQuery({
    queryKey: ['onboarding'],
    queryFn: api.onboarding,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  const save = useMutation({
    mutationFn: (input: {
      tourId: string;
      version: number;
      step?: string | null;
      status: 'active' | 'completed' | 'dismissed' | 'reset';
    }) =>
      api.updateOnboarding(input.tourId, {
        version: input.version,
        step: input.step,
        status: input.status,
      }),
    onSuccess: (saved) =>
      queryClient.setQueryData(['onboarding'], (previous: typeof progress.data) => ({
        tours: { ...previous?.tours, [saved.tourId]: saved },
      })),
  });

  // 初めての人には、最後の質問に答えるまで灯りの夜で通す。流れに入った印は、すぐにサーバーへ残す
  // （案内を終えたあとに開き直しても、続きからになるように）。
  const first = !!progress.data && inFirstNight(progress.data.tours);
  const settled = !!progress.data || progress.isError;
  useLayoutEffect(() => {
    if (settled) holdNight(first);
  }, [settled, first]);
  const marked = !!progress.data?.tours[FIRST_THEME];
  // biome-ignore lint/correctness/useExhaustiveDependencies: 印を付けるのは1回だけ
  useEffect(() => {
    if (first && !marked) save.mutate({ tourId: FIRST_THEME, version: 1, status: 'active' });
  }, [first, marked]);
  // 「あなたはどなたですか？」をたずねているあいだと、これからたずねるところでは、ほかの質問を出さない。
  const claiming = claim.busy || (claim.pending && path === '/');
  const question =
    active || claiming || !progress.data
      ? null
      : nextQuestion(progress.data.tours, path, laterTours());

  const answerTheme = useCallback(
    (theme: 'dark' | 'light') => {
      setDisplaySettings({ theme });
      void api.updateMe({ theme }).then(
        (updated) => queryClient.setQueryData(['me'], updated),
        () => undefined,
      );
      save.mutate({ tourId: FIRST_THEME, version: 1, status: 'completed' });
    },
    [save, queryClient],
  );
  // 途中で自分から「明るい」を選んでいた人には、もう聞かない。
  const chosen = question === 'theme' && getDisplaySettings().theme === 'light';
  // biome-ignore lint/correctness/useExhaustiveDependencies: 答えるのは1回だけ
  useEffect(() => {
    if (chosen) answerTheme('light');
  }, [chosen]);
  // 地図はいつも夜なので、そこで聞くと、選んでも何も変わらないように見える。家系図へ戻ってから聞く。
  const askTheme = question === 'theme' && !chosen;
  const onMap = arrived(path, '/map');
  useEffect(() => {
    if (askTheme && onMap) void navigate({ to: '/', search: { person: undefined } });
  }, [askTheme, onMap, navigate]);

  // この人に見せる手順だけ（役割や、家系図につながっているかで変わる）。
  const steps = useMemo(
    () => (active ? active.tour.steps.filter((step) => !step.skip?.(context)) : []),
    [active, context],
  );
  const step = active ? steps[active.index] : undefined;

  // 画面がそろうのを待っているツアーを、少ししてからもう一度たずねるための合図。
  const [recheck, setRecheck] = useState(0);

  // 家系図の中の自分をまだ選んでいない人には、家系図を開いたときに一度だけたずねる。
  const treeShown = useQuery({ queryKey: ['tree'], queryFn: api.tree, enabled: false }).isSuccess;
  const ask = claim.pending && !claim.busy && !active && path === '/' && treeShown;
  const askSelf = claim.open;
  useEffect(() => {
    if (ask) askSelf();
  }, [ask, askSelf]);

  // まだ見ていないツアーを、ひとりでに始める（途中なら続きから）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: recheck は、たずね直すための合図
  useEffect(() => {
    if (active || claim.busy || !progress.data) return;
    for (const tour of Object.values(tours)) {
      if (tour.startsOn && !tour.startsOn(path)) continue;
      const record = progress.data.tours[tour.id];
      const seen = record && record.version >= tour.version;
      const done = record && (record.completedAt || record.dismissedAt);
      if (seen && done) continue;
      // 前の版を見終えた人には、始まりの画面にいるときだけ出す（お知らせなどから開いた画面から、連れ出さない）。
      if (done && tour.home && path !== tour.home) continue;
      if (laterTours().includes(tour.id) || closed.current.has(tour.id)) continue;
      if (tour.ready && !tour.ready()) {
        const timer = window.setTimeout(() => setRecheck((value) => value + 1), 1000);
        return () => window.clearTimeout(timer);
      }
      // 先に「あなたはどなたですか？」をたずねる。つないだ人には、自分を指して案内できる。
      if (tour === welcomeTour && claim.pending) {
        if (path !== '/') void navigate({ to: '/', search: { person: undefined } });
        return;
      }
      const visible = tour.steps.filter((candidate) => !candidate.skip?.(context));
      const resumeAt = seen && record.step ? visible.findIndex((s) => s.id === record.step) : 0;
      setActive({ tour, index: Math.max(0, resumeAt) });
      return;
    }
  }, [active, claim.busy, claim.pending, progress.data, path, context, recheck]);

  // その画面だけのツアー（ひろばなど）は、ほかの画面へ移ったらいったん止める。
  // 進み具合は覚えているので、戻ってきたら続きから始まる。
  useEffect(() => {
    if (active?.tour.startsOn && !active.tour.startsOn(path)) setActive(null);
  }, [active, path]);

  // その手順の画面へ移る。
  useEffect(() => {
    if (step?.path && path !== step.path) void navigate({ to: step.path });
  }, [step, path, navigate]);

  // 進み具合を覚える。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手順が変わったときだけ
  useEffect(() => {
    if (!active || !step) return;
    save.mutate({
      tourId: active.tour.id,
      version: active.tour.version,
      step: step.id,
      status: 'active',
    });
  }, [active?.tour.id, step?.id]);

  const finish = useCallback(
    (status: 'completed' | 'dismissed') => {
      if (!active) return;
      closed.current.add(active.tour.id);
      save.mutate({ tourId: active.tour.id, version: active.tour.version, status });
      setActive(null);
    },
    [active, save],
  );

  const next = useCallback(() => {
    if (!active) return;
    if (active.index + 1 >= steps.length) finish('completed');
    else setActive({ ...active, index: active.index + 1 });
  }, [active, steps.length, finish]);

  const back = useCallback(() => {
    setActive((current) =>
      current && current.index > 0 ? { ...current, index: current.index - 1 } : current,
    );
  }, []);

  const later = useCallback(() => {
    if (!active) return;
    rememberLater(active.tour.id);
    setActive(null);
  }, [active]);

  // 「◯◯へ行きましょう」は、その画面へ移ったら進む。
  useEffect(() => {
    if (step?.advance === 'route' && step.to && arrived(path, step.to)) next();
  }, [step, path, next]);

  const restart = useCallback(
    (tourId: string) => {
      const tour = tours[tourId];
      if (!tour) return;
      forgetLater(tourId);
      closed.current.delete(tourId);
      // 前からいる人が見直すときは、最初の流れ（灯りの夜と最後の質問）には入れない。
      if (!queryClient.getQueryData<typeof progress.data>(['onboarding'])?.tours[FIRST_THEME])
        save.mutate({ tourId: FIRST_THEME, version: 1, status: 'completed' });
      save.mutate({ tourId, version: tour.version, status: 'reset' });
      // 覚えている進み具合も、すぐに「まだ見ていない」にする（ひとりでに始まるように）。
      queryClient.setQueryData(['onboarding'], (previous: typeof progress.data) => ({
        tours: {
          ...previous?.tours,
          [FIRST_THEME]: previous?.tours[FIRST_THEME] ?? {
            version: 1,
            step: null,
            completedAt: new Date().toISOString(),
            dismissedAt: null,
          },
          [tourId]: { version: tour.version, step: null, completedAt: null, dismissedAt: null },
        },
      }));
      if (tour.home && tour.startsOn && !tour.startsOn(path)) {
        // その画面だけのツアーは、その画面へ移ってから始まる。
        setActive(null);
        void navigate({ to: tour.home });
      } else {
        setActive({ tour, index: 0 });
      }
    },
    [save, queryClient, path, navigate],
  );

  const closePerson = !!step?.closePerson;
  const value = useMemo(
    () => ({ restart, active: !!active, closePerson }),
    [restart, active, closePerson],
  );
  // 戻れるのは、ひとつ前が「次へ」で進む手順のときだけ（押す・移る手順には戻れない）。
  const canGoBack = !!active && active.index > 0 && steps[active.index - 1]?.advance === 'next';

  return (
    <TourContext.Provider value={value}>
      {children}
      {active && step && (
        <TourOverlay
          stepKey={`${active.tour.id}:${step.id}`}
          title={step.title()}
          body={step.body(context)}
          position={active.index + 1}
          total={steps.length}
          selector={step.target?.(context) ?? null}
          advance={step.advance}
          clear={step.clear}
          onNext={next}
          onBack={canGoBack ? back : null}
          onLater={later}
          onSkip={() => finish('dismissed')}
        />
      )}
      {question === 'plaza' && (
        <PlazaInvitation
          onAnswer={(go) => {
            save.mutate({ tourId: FIRST_THEME, version: 1, step: 'asked', status: 'active' });
            if (go) void navigate({ to: '/plaza' });
          }}
        />
      )}
      {askTheme && !onMap && <ThemeQuestion onAnswer={answerTheme} />}
    </TourContext.Provider>
  );
}
