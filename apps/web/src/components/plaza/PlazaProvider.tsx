import type { GameId, OnlineUser, RoomError, RoomView, ServerMessage } from '@family-tree/plaza';
import { useQueryClient } from '@tanstack/react-query';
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
import { useNotices } from '@/components/notices/NoticeProvider';
import type { WalletSummary } from '@/lib/api';
import { type ConnectionStatus, PlazaConnection } from '@/lib/plaza/connection';
import { PlazaState } from '@/lib/plaza/state';

/** いまいる場所。ページが開いたときに知らせ、つなぎ直したら送り直す。 */
export type PlazaLocation =
  | { kind: 'plaza' }
  | { kind: 'away' }
  | { kind: 'room'; game: GameId; room: string };

interface PlazaContext {
  state: PlazaState;
  connection: PlazaConnection;
  status: ConnectionStatus;
  selfId: string | null;
  online: OnlineUser[];
  room: RoomView | null;
  game: { room: string; state: unknown } | null;
  error: { code: RoomError; at: number } | null;
  /** いちばん新しい花火（打ち上げた人と時刻、#28）。 */
  fireworks: { by: string; at: number } | null;
  setLocation: (location: PlazaLocation) => void;
  /** 入口から入る：部屋ができたら（入れたら）その部屋を返す。 */
  enterRoom: (game: GameId) => Promise<RoomView>;
  /** 画面を暗くする（暗くなりきったら解決）。 */
  cover: () => Promise<void>;
  reveal: () => void;
}

const Context = createContext<PlazaContext | null>(null);

export function usePlaza(): PlazaContext {
  const value = useContext(Context);
  if (!value) throw new Error('usePlaza は PlazaProvider の中で使ってください');
  return value;
}

const FADE_MS = 480;

/**
 * ひろばの画面すべて（ひろば・アバター作り・部屋）で1本の接続を使い回す。
 * ページを移っても切れないので、招待はどこにいても届く。
 */
export function PlazaProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const notices = useNotices();
  const [state] = useState(() => new PlazaState());
  const handler = useRef<(message: ServerMessage) => void>(() => {});
  const [connection] = useState(() => new PlazaConnection((message) => handler.current(message)));
  const [status, setStatus] = useState<ConnectionStatus>(connection.status);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [online, setOnline] = useState<OnlineUser[]>([]);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [game, setGame] = useState<{ room: string; state: unknown } | null>(null);
  const [error, setError] = useState<{ code: RoomError; at: number } | null>(null);
  const [fireworks, setFireworks] = useState<{ by: string; at: number } | null>(null);
  const [dark, setDark] = useState(false);
  const location = useRef<PlazaLocation>({ kind: 'away' });
  const waiting = useRef<{
    resolve: (room: RoomView) => void;
    reject: (error: RoomError) => void;
  } | null>(null);

  const sendLocation = useCallback(() => {
    const current = location.current;
    if (current.kind === 'room') {
      connection.send({ t: 'room-enter', game: current.game, room: current.room });
    } else {
      connection.send({ t: 'where', where: current.kind });
    }
  }, [connection]);

  handler.current = (message) => {
    state.handle(message);
    switch (message.t) {
      case 'hello':
        setSelfId(message.self);
        state.selfId = message.self;
        setOnline(message.online);
        // つながった（つなぎ直した）ら、いまの場所を知らせる。
        sendLocation();
        return;
      case 'online':
        setOnline(message.users);
        return;
      case 'room':
        setRoom(message.room);
        if (message.room.state === 'lobby') setGame(null);
        waiting.current?.resolve(message.room);
        waiting.current = null;
        return;
      case 'game':
        setGame({ room: message.room, state: message.state });
        return;
      case 'error':
        setError({ code: message.code, at: Date.now() });
        waiting.current?.reject(message.code);
        waiting.current = null;
        return;
      case 'notice':
        // 招待・プレゼント・実績などの知らせ（#31）。どの画面にも出す係に渡す。
        notices.push(message.notice);
        if (message.notice.kind === 'achievement') {
          void queryClient.invalidateQueries({ queryKey: ['plaza-achievements'] });
        }
        return;
      case 'world':
        // ひろば全体の効き目（景色・お天気）が変わった。飾りを読み直す（#28）。
        // 取り消されたときは、使った品が持ち物に戻るので、持ち物も読み直す。
        for (const key of ['plaza-decor', 'plaza-effects', 'plaza-inventory']) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
        return;
      case 'aquarium':
        // ひろばの水槽の魚が飾りかえられた（#37）。
        for (const key of ['plaza-aquarium', 'plaza-tank']) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
        return;
      case 'fireworks':
        setFireworks({ by: message.by, at: Date.now() });
        return;
      case 'wallet':
        // 別のタブや別の画面でコインが増えたり減ったりしても、数をすぐ合わせる。
        queryClient.setQueryData<WalletSummary>(['plaza-wallet'], (previous) =>
          previous ? { ...previous, balance: message.balance } : previous,
        );
        void queryClient.invalidateQueries({ queryKey: ['plaza-wallet'] });
        void queryClient.invalidateQueries({ queryKey: ['plaza-wallet-history'] });
        return;
      default:
        return;
    }
  };

  useEffect(() => {
    const off = connection.onStatus(setStatus);
    // 開発時の StrictMode は effect を2回走らせるので、すぐには繋がず一拍おく。
    const timer = setTimeout(() => connection.connect(), 0);
    return () => {
      clearTimeout(timer);
      off();
      connection.close();
    };
  }, [connection]);

  const cover = useCallback(
    () =>
      new Promise<void>((resolve) => {
        setDark(true);
        setTimeout(resolve, FADE_MS);
      }),
    [],
  );

  // 知らせから部屋へ入るときは、ひろばを暗くしてから移る（部屋の画面が明るくする）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いているあいだだけ、一度決める
  useEffect(() => {
    notices.setBeforeNavigate(cover);
    return () => notices.setBeforeNavigate(null);
  }, [cover]);

  const value = useMemo<PlazaContext>(
    () => ({
      state,
      connection,
      status,
      selfId,
      online,
      room,
      game,
      error,
      fireworks,
      setLocation: (next) => {
        location.current = next;
        if (next.kind !== 'room') {
          setRoom(null);
          setGame(null);
        }
        if (connection.status === 'open') sendLocation();
      },
      enterRoom: (gameId) =>
        new Promise<RoomView>((resolve, reject) => {
          waiting.current = { resolve, reject };
          connection.send({ t: 'room-enter', game: gameId });
          setTimeout(() => {
            if (waiting.current?.resolve === resolve) {
              waiting.current = null;
              reject('room-missing');
            }
          }, 8000);
        }),
      cover,
      reveal: () => setDark(false),
    }),
    [state, connection, status, selfId, online, room, game, error, fireworks, cover, sendLocation],
  );

  return (
    <Context.Provider value={value}>
      {children}
      <div
        aria-hidden
        data-blackout={dark}
        className="fixed inset-0 z-[70] bg-black transition-opacity ease-[var(--ease-out-expo)]"
        style={{
          opacity: dark ? 1 : 0,
          pointerEvents: dark ? 'auto' : 'none',
          transitionDuration: `${FADE_MS}ms`,
        }}
      />
    </Context.Provider>
  );
}
