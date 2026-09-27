import { type Notice, noticeRules } from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '@/lib/api';
import { type NoticeTarget, shouldToast } from './kinds';
import { NoticeToasts } from './NoticeToasts';

interface NoticeContextValue {
  /** 受信箱（残しておく知らせ）。 */
  inbox: { notices: Notice[]; unread: number } | undefined;
  /** 画面の上に出ている知らせ。 */
  toasts: Notice[];
  /** リアルタイムで届いた知らせ（ひろばの接続から）。 */
  push: (notice: Notice) => void;
  dismiss: (id: string) => void;
  markRead: (input: { ids?: string[]; all?: boolean }) => void;
  /** 知らせを押して、その場所へ行く（読んだことにする）。 */
  go: (notice: Notice, target: NoticeTarget) => Promise<void>;
  /** 部屋へ移る前にすること（ひろばの暗転）を決める。 */
  setBeforeNavigate: (fn: (() => Promise<void>) | null) => void;
  /** 答える知らせ（対決の申し込み、#41）に、受ける・ことわるで答える。 */
  answer: (notice: Notice, accept: boolean) => void;
  /** 答えを届ける係を決める（ひろばの接続があるあいだだけ）。 */
  setAnswer: (fn: ((notice: Notice, accept: boolean) => void) | null) => void;
}

const NoticeContext = createContext<NoticeContextValue | null>(null);

export function useNotices(): NoticeContextValue {
  const value = useContext(NoticeContext);
  if (!value) throw new Error('useNotices は NoticeProvider の中で使ってください');
  return value;
}

/** ひろばの外の画面では、これくらいの間隔で受信箱を見に行く。 */
const POLL_MS = 30_000;

/**
 * 知らせ（rnakaa/family-tree#31）。どの画面にも1つ。
 * ひろばにいるあいだはリアルタイムで届き（PlazaProvider が push する）、
 * ほかの画面では受信箱をときどき見て、新しい知らせを画面の上に出す。
 */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const pathRef = useRef(path);
  pathRef.current = path;
  const inbox = useQuery({
    queryKey: ['plaza-notices'],
    queryFn: api.plazaNotices,
    refetchInterval: POLL_MS,
  });
  const [toasts, setToasts] = useState<(Notice & { shownAt: number })[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const beforeNavigate = useRef<(() => Promise<void>) | null>(null);
  const answerer = useRef<((notice: Notice, accept: boolean) => void) | null>(null);

  const show = useCallback((notice: Notice) => {
    if (!shouldToast(notice, pathRef.current)) return;
    setToasts((list) =>
      list.some((entry) => entry.id === notice.id)
        ? list
        : [...list, { ...notice, shownAt: Date.now() }],
    );
  }, []);

  // 受信箱に新しく入った知らせを出す（開いたときに、もうあったものは出さない）。
  useEffect(() => {
    const list = inbox.data?.notices;
    if (!list) return;
    if (!seen.current) {
      seen.current = new Set(list.map((notice) => notice.id));
      return;
    }
    for (const notice of list) {
      if (seen.current.has(notice.id)) continue;
      seen.current.add(notice.id);
      if (!notice.readAt) show(notice);
    }
  }, [inbox.data, show]);

  const push = useCallback(
    (notice: Notice) => {
      seen.current?.add(notice.id);
      show(notice);
      if (noticeRules[notice.kind].keep) {
        void queryClient.invalidateQueries({ queryKey: ['plaza-notices'] });
      }
    },
    [queryClient, show],
  );

  // 知らせは、種類ごとの時間がたったら消える。
  useEffect(() => {
    if (toasts.length === 0) return;
    const next = Math.min(...toasts.map((notice) => notice.shownAt + noticeRules[notice.kind].ms));
    const timer = setTimeout(
      () =>
        setToasts((list) =>
          list.filter((notice) => Date.now() < notice.shownAt + noticeRules[notice.kind].ms),
        ),
      Math.max(0, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [toasts]);

  const read = useMutation({
    mutationFn: api.readNotices,
    onSuccess: (result) => {
      queryClient.setQueryData<{ notices: Notice[]; unread: number }>(
        ['plaza-notices'],
        (previous) => (previous ? { ...previous, unread: result.unread } : previous),
      );
      void queryClient.invalidateQueries({ queryKey: ['plaza-notices'] });
    },
  });

  const value = useMemo<NoticeContextValue>(
    () => ({
      inbox: inbox.data,
      toasts,
      push,
      dismiss: (id) => setToasts((list) => list.filter((notice) => notice.id !== id)),
      markRead: (input) => read.mutate(input),
      go: async (notice, target) => {
        setToasts((list) => list.filter((entry) => entry.id !== notice.id));
        if (noticeRules[notice.kind].keep && !notice.readAt) read.mutate({ ids: [notice.id] });
        if (target.to === '/plaza/$game/$roomId') {
          // 部屋へ入るときだけ、ひろばを暗くしてから移る（部屋の画面が明るくする）。
          await beforeNavigate.current?.();
          await navigate({ to: target.to, params: target.params });
        } else {
          await navigate({ to: target.to });
        }
      },
      setBeforeNavigate: (fn) => {
        beforeNavigate.current = fn;
      },
      answer: (notice, accept) => {
        setToasts((list) => list.filter((entry) => entry.id !== notice.id));
        answerer.current?.(notice, accept);
      },
      setAnswer: (fn) => {
        answerer.current = fn;
      },
    }),
    [inbox.data, toasts, push, read, navigate],
  );

  return (
    <NoticeContext.Provider value={value}>
      {children}
      <NoticeToasts />
    </NoticeContext.Provider>
  );
}
