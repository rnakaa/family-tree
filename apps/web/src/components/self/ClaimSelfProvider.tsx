import type { SessionUser } from '@family-tree/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useRouterState } from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, type TourProgress } from '@/lib/api';
import { ClaimSelfDialog } from './ClaimSelfDialog';

/** 「あなたはどなたですか？」をたずねたかどうかを、案内ツアーと同じところ（サーバー）に覚える名前。 */
const CLAIM_SELF = 'claim-self';
/** つないだあと、図がその人へ寄るのを見てもらう時間。案内は、そのあとで始める。 */
const ADMIRE_MS = 2800;

interface ClaimSelfApi {
  /** まだ家系図の自分を選んでいなくて、一度もたずねていない。 */
  pending: boolean;
  /** 選ぶ画面が開いているか、つないだばかり（ほかのカードを出さずに待つ）。 */
  busy: boolean;
  /** いま家系図の中にいる自分。人物が削除されていれば null。 */
  selfId: string | null;
  open: () => void;
  /** 外したあとなど、もう一度たずねなくてよいとき。 */
  settle: () => void;
  /** 変わった自分を、画面のすべてに行きわたらせる。 */
  apply: (me: SessionUser) => Promise<void>;
  /** つないだばかりの人。家系図が、その人へ寄ったら消す。 */
  linked: string | null;
  arrived: () => void;
}

const ClaimSelfContext = createContext<ClaimSelfApi | null>(null);

export function useClaimSelf(): ClaimSelfApi {
  const value = useContext(ClaimSelfContext);
  if (!value) throw new Error('useClaimSelf は ClaimSelfProvider の中で使ってください');
  return value;
}

/** 家系図の中の「自分」を選ぶ画面。どの画面からでも開ける。いつたずねるかは TourProvider が決める。 */
export function ClaimSelfProvider({ me, children }: { me: SessionUser; children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const onTree = useRouterState({ select: (state) => state.location.pathname === '/' });
  const [open, setOpen] = useState(false);
  const [admiring, setAdmiring] = useState(false);
  const [linked, setLinked] = useState<string | null>(null);

  const progress = useQuery({
    queryKey: ['onboarding'],
    queryFn: api.onboarding,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const tree = useQuery({
    queryKey: ['tree'],
    queryFn: api.tree,
    staleTime: 60_000,
    enabled: onTree || open,
  });

  // 選んだ人物が、あとで削除されていることがある。
  const missing =
    !!me.personId &&
    !!tree.data &&
    !tree.isFetching &&
    !tree.data.persons.some((person) => person.id === me.personId);
  const selfId = missing ? null : (me.personId ?? null);
  const record = progress.data?.tours[CLAIM_SELF];
  const pending =
    !open && !!progress.data && !selfId && !record?.completedAt && !record?.dismissedAt;

  const remember = useCallback(
    (status: 'completed' | 'dismissed') => {
      const now = new Date().toISOString();
      queryClient.setQueryData<{ tours: Record<string, TourProgress> }>(['onboarding'], (saved) =>
        saved
          ? {
              tours: {
                ...saved.tours,
                [CLAIM_SELF]: {
                  version: 1,
                  step: null,
                  completedAt: status === 'completed' ? now : null,
                  dismissedAt: status === 'dismissed' ? now : null,
                },
              },
            }
          : saved,
      );
      // 覚えられなくても、この画面を開いているあいだは、もうたずねない。
      void api.updateOnboarding(CLAIM_SELF, { version: 1, status }).catch(() => undefined);
    },
    [queryClient],
  );

  const apply = useCallback(
    async (updated: SessionUser) => {
      queryClient.setQueryData(['me'], updated);
      // 続柄・質問・花壇など、自分がだれかで変わるものを読み直す。
      const kept = ['me', 'onboarding', 'settings'];
      const others = queryClient.invalidateQueries({
        predicate: (query) => !kept.includes(String(query.queryKey[0])),
      });
      // 足したばかりの人が図に入ってから、「自分」を切り替える。
      await queryClient.refetchQueries({ queryKey: ['tree'] });
      await router.invalidate();
      void others.catch(() => undefined);
    },
    [queryClient, router],
  );

  useEffect(() => {
    if (!admiring) return;
    const timer = window.setTimeout(() => setAdmiring(false), ADMIRE_MS);
    return () => window.clearTimeout(timer);
  }, [admiring]);

  const show = useCallback(() => setOpen(true), []);
  const settle = useCallback(() => remember('completed'), [remember]);
  const arrived = useCallback(() => setLinked(null), []);
  const value = useMemo(
    () => ({
      pending,
      busy: open || admiring,
      selfId,
      open: show,
      settle,
      apply,
      linked,
      arrived,
    }),
    [pending, open, admiring, selfId, show, settle, apply, linked, arrived],
  );

  return (
    <ClaimSelfContext.Provider value={value}>
      {children}
      <ClaimSelfDialog
        open={open}
        me={me}
        selfId={selfId}
        payload={tree.data}
        onLater={() => {
          setOpen(false);
          remember('dismissed');
        }}
        onLinked={async (updated) => {
          await apply(updated);
          remember('completed');
          setLinked(updated.personId ?? null);
          setAdmiring(true);
          setOpen(false);
        }}
      />
    </ClaimSelfContext.Provider>
  );
}
