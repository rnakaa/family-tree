import type {
  AchievementTier,
  GameId,
  OnlineUser,
  RoomError,
  RoomView,
  ServerMessage,
} from '@family-tree/plaza';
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
import type { WalletSummary } from '@/lib/api';
import { type ConnectionStatus, PlazaConnection } from '@/lib/plaza/connection';
import { PlazaState } from '@/lib/plaza/state';

/** いまいる場所。ページが開いたときに知らせ、つなぎ直したら送り直す。 */
export type PlazaLocation =
  | { kind: 'plaza' }
  | { kind: 'away' }
  | { kind: 'room'; game: GameId; room: string };

export interface Invitation {
  key: string;
  from: { id: string; name: string };
  room: { id: string; game: GameId };
}

/** 広場の外にいるときに届いたプレゼントの知らせ。 */
export interface GiftNotice {
  key: string;
  from: { id: string; name: string };
}

/** とった実績の知らせ（#29）。 */
export interface AchievementNotice {
  key: string;
  id: string;
  tier: AchievementTier;
  coins: number;
  /** 届いた時刻（7秒で消える）。 */
  at: number;
}

/** 実績の知らせを出しておく時間。 */
const ACHIEVEMENT_NOTICE_MS = 7000;

interface PlazaContext {
  state: PlazaState;
  connection: PlazaConnection;
  status: ConnectionStatus;
  selfId: string | null;
  online: OnlineUser[];
  room: RoomView | null;
  game: { room: string; state: unknown } | null;
  error: { code: RoomError; at: number } | null;
  invitations: Invitation[];
  dismissInvitation: (key: string) => void;
  giftNotices: GiftNotice[];
  dismissGiftNotice: (key: string) => void;
  /** いちばん新しい花火（打ち上げた人と時刻、#28）。 */
  fireworks: { by: string; at: number } | null;
  /** とった実績の知らせ（#29）。 */
  achievementNotices: AchievementNotice[];
  dismissAchievementNotice: (key: string) => void;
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
  const [state] = useState(() => new PlazaState());
  const handler = useRef<(message: ServerMessage) => void>(() => {});
  const [connection] = useState(() => new PlazaConnection((message) => handler.current(message)));
  const [status, setStatus] = useState<ConnectionStatus>(connection.status);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [online, setOnline] = useState<OnlineUser[]>([]);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [game, setGame] = useState<{ room: string; state: unknown } | null>(null);
  const [error, setError] = useState<{ code: RoomError; at: number } | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [giftNotices, setGiftNotices] = useState<GiftNotice[]>([]);
  const [fireworks, setFireworks] = useState<{ by: string; at: number } | null>(null);
  const [achievementNotices, setAchievementNotices] = useState<AchievementNotice[]>([]);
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
      case 'invited':
        setInvitations((list) => [
          ...list.filter((entry) => entry.room.id !== message.room.id),
          { key: `${message.room.id}-${Date.now()}`, from: message.from, room: message.room },
        ]);
        return;
      case 'gift-arrived':
        setGiftNotices((list) => [
          ...list,
          { key: `${message.from.id}-${Date.now()}`, from: message.from },
        ]);
        return;
      case 'world':
        // ひろば全体の効き目（景色・お天気）が変わった。飾りを読み直す（#28）。
        // 取り消されたときは、使った品が持ち物に戻るので、持ち物も読み直す。
        for (const key of ['plaza-decor', 'plaza-effects', 'plaza-inventory']) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
        return;
      case 'fireworks':
        setFireworks({ by: message.by, at: Date.now() });
        return;
      case 'achievement':
        setAchievementNotices((list) => [
          ...list,
          {
            key: `${message.id}-${message.tier}-${Date.now()}`,
            id: message.id,
            tier: message.tier,
            coins: message.coins,
            at: Date.now(),
          },
        ]);
        void queryClient.invalidateQueries({ queryKey: ['plaza-achievements'] });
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

  // 招待は30秒で消える。
  useEffect(() => {
    if (invitations.length === 0) return;
    const timer = setTimeout(() => setInvitations((list) => list.slice(1)), 30_000);
    return () => clearTimeout(timer);
  }, [invitations]);

  // 実績の知らせは、届いてから7秒で消える（いっしょに届いたものは、いっしょに消える）。
  useEffect(() => {
    if (achievementNotices.length === 0) return;
    const oldest = Math.min(...achievementNotices.map((notice) => notice.at));
    const timer = setTimeout(
      () =>
        setAchievementNotices((list) =>
          list.filter((notice) => Date.now() - notice.at < ACHIEVEMENT_NOTICE_MS),
        ),
      Math.max(0, oldest + ACHIEVEMENT_NOTICE_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [achievementNotices]);

  // プレゼントの知らせは12秒で消える。
  useEffect(() => {
    if (giftNotices.length === 0) return;
    const timer = setTimeout(() => setGiftNotices((list) => list.slice(1)), 12_000);
    return () => clearTimeout(timer);
  }, [giftNotices]);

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
      invitations,
      dismissInvitation: (key) =>
        setInvitations((list) => list.filter((entry) => entry.key !== key)),
      giftNotices,
      dismissGiftNotice: (key) =>
        setGiftNotices((list) => list.filter((entry) => entry.key !== key)),
      fireworks,
      achievementNotices,
      dismissAchievementNotice: (key) =>
        setAchievementNotices((list) => list.filter((entry) => entry.key !== key)),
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
      cover: () =>
        new Promise<void>((resolve) => {
          setDark(true);
          setTimeout(resolve, FADE_MS);
        }),
      reveal: () => setDark(false),
    }),
    [
      state,
      connection,
      status,
      selfId,
      online,
      room,
      game,
      error,
      invitations,
      giftNotices,
      fireworks,
      achievementNotices,
      sendLocation,
    ],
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
