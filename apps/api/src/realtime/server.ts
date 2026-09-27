import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { PLAZA_WS_PATH, seededRandom } from '@family-tree/plaza';
import { WebSocket, WebSocketServer } from 'ws';
import { auth, trustedOrigins } from '../auth.js';
import { getDb } from '../db/index.js';
import { env, isProduction } from '../env.js';
import { logger } from '../logger.js';
import {
  loadProfile,
  presenceUpdates,
  recordGame,
  recordStats,
  StatBuffer,
  syncCollection,
  track,
} from '../services/achievements.js';
import {
  keepCatch,
  loadTackle,
  recordBoat,
  recordCatch,
  treasureLeft,
  useBait,
} from '../services/fishing.js';
import { recordMatch } from '../services/matches.js';
import { loadPet } from '../services/pets.js';
import { loadAvatar } from '../services/plaza.js';
import { subscribe } from '../services/plaza-events.js';
import { claimReward } from '../services/rewards.js';
import { enterTournamentMatch } from '../services/tournaments.js';
import { unopenedGifts } from '../services/wardrobe.js';
import { createGameSession } from './games.js';
import { PlazaHub, type PlazaUser } from './hub.js';
import type { AchievementSink } from './tracker.js';

/** 接続が生きているかを確かめる間隔。スマホの回線が黙って切れたときに気づくため。 */
const HEARTBEAT_MS = 25_000;
/** 1通の上限。位置や吹き出しには十分で、大きなものは送れない。 */
const MAX_PAYLOAD = 4 * 1024;

function headersOf(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else headers.set(key, value);
  }
  return headers;
}

function refuse(socket: Duplex, status: number, message: string): void {
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

/**
 * ログインしている人だけを通す。
 * WebSocket はCookieが自動で付くので、別のサイトから開かれた接続（送信元が違う）は断る。
 */
export async function authenticate(request: IncomingMessage): Promise<PlazaUser | null> {
  const origin = request.headers.origin;
  if (!origin || !trustedOrigins().includes(origin)) return null;
  const session = await auth.api.getSession({ headers: headersOf(request) }).catch(() => null);
  if (!session?.user) return null;
  const raw = session.user as Record<string, unknown>;
  if (raw.disabledAt) return null;
  const name = session.user.name?.trim() || session.user.email.split('@')[0] || '?';
  const [{ avatar }, profile, pet] = await Promise.all([
    loadAvatar(getDb(), session.user.id),
    // 名札の飾り（#29）とペット（#44）は読めなくても、ひろばには入れる。
    loadProfile(getDb(), session.user.id).catch(() => ({ title: null, badges: [] })),
    loadPet(getDb(), session.user.id).catch(() => null),
  ]);
  const locale = typeof raw.locale === 'string' ? raw.locale : undefined;
  return { id: session.user.id, name, avatar, locale, ...profile, pet };
}

/** ひろばの細かい出来事で増える、実績の数える物（#29）。10秒ごとに、まとめて書く。 */
const statBuffer = new StatBuffer((userId, updates) => recordStats(getDb(), userId, updates));

const achievementSink: AchievementSink = {
  record: (userId, updates) => statBuffer.add(userId, updates),
  present: (userId, now) =>
    track(
      presenceUpdates(getDb(), userId, new Date(now)).then((updates) =>
        statBuffer.add(userId, updates),
      ),
    ),
  flush: (userId) => track(statBuffer.flush(userId)),
};

/** E2E では、遊びの乱数を1局ごとに同じ並びにする（本番では決して使わない）。 */
function gameSeed(): number | undefined {
  return isProduction() ? undefined : env().PLAZA_GAME_SEED;
}

function createHub(): PlazaHub {
  const seed = gameSeed();
  return new PlazaHub({
    sessionRandom: seed === undefined ? undefined : () => seededRandom(seed),
    loadAvatar: async (userId) => (await loadAvatar(getDb(), userId)).avatar,
    createSession: createGameSession,
    pendingGifts: (userId) => unopenedGifts(getDb(), userId),
    reward: async (claim) => {
      const reward = await claimReward(getDb(), claim);
      // 実績（#29）：遊んだ・勝った・全問正解など。報酬で増えたコインと持ち物も数え直す。
      track(recordGame(getDb(), claim).then(() => syncCollection(getDb(), claim.userId)));
      return reward;
    },
    catches: {
      record: (claim) => recordCatch(getDb(), claim),
      keep: (userId, catchId, keep) => keepCatch(getDb(), userId, catchId, keep),
      treasureLeft: (userId) => treasureLeft(getDb(), userId),
      boat: (userIds) => recordBoat(getDb(), userIds),
    },
    tackle: {
      load: (userId) => loadTackle(getDb(), userId),
      useBait: (userId, itemId) => useBait(getDb(), userId, itemId),
    },
    achievements: achievementSink,
    loadProfile: async (userId) => ({
      ...(await loadProfile(getDb(), userId)),
      pet: await loadPet(getDb(), userId).catch(() => null),
    }),
    // トーナメントの試合（#42）。
    tournaments: {
      enter: (userId, id) => enterTournamentMatch(getDb(), userId, id),
    },
    // 勝負の記録（#41）。対決のおまけでコインが増えたら、実績のコインも数え直す。
    matches: {
      record: (result) =>
        recordMatch(getDb(), result).then(async ({ bonus }) => {
          if (bonus > 0 && result.duel) await syncCollection(getDb(), result.duel.accepter);
        }),
    },
  });
}

export interface RealtimeHandle {
  hub: PlazaHub;
  close(): Promise<void>;
}

/** HTTPサーバーに、ひろばの WebSocket を相乗りさせる。 */
export function attachRealtime(
  server: Server,
  hub = createHub(),
  events: typeof subscribe | null = subscribe,
): RealtimeHandle {
  statBuffer.start();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  const alive = new WeakMap<WebSocket, boolean>();

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (path !== PLAZA_WS_PATH) {
      refuse(socket, 404, 'Not Found');
      return;
    }
    authenticate(request)
      .catch((error: unknown) => {
        // 確かめられなかったときも、つなぎかけのまま待たせない（画面はつなぎ直す）。
        logger.warn({ err: error }, 'ひろばに入る人を確かめられません');
        refuse(socket, 503, 'Service Unavailable');
        return undefined;
      })
      .then((user) => {
        if (user === undefined) return;
        if (!user) {
          refuse(socket, 401, 'Unauthorized');
          return;
        }
        // 確かめているあいだに、画面の方が接続をやめていたら、何もしない。
        if (socket.destroyed) return;
        wss.handleUpgrade(request, socket, head, (ws) => {
          alive.set(ws, true);
          const peer = {
            send: (data: string) => {
              if (ws.readyState === WebSocket.OPEN) ws.send(data);
            },
            close: (code: number, reason: string) => ws.close(code, reason),
          };
          ws.on('pong', () => alive.set(ws, true));
          ws.on('message', (data, isBinary) => {
            if (isBinary) return;
            hub.receive(user.id, peer, data.toString());
          });
          ws.on('close', () => hub.disconnect(user.id, peer));
          ws.on('error', (error) => logger.debug({ err: error }, 'ひろばの接続でエラー'));
          hub.connect(user, peer);
          logger.debug({ userId: user.id, players: hub.size }, 'ひろばに入りました');
        });
      });
  });

  // API からの知らせ（プレゼントなど）を受け取る。
  const listening = events
    ? events((event) => hub.onEvent(event)).catch((error) => {
        logger.warn({ err: error }, 'ひろばの知らせを受け取れません');
        return null;
      })
    : Promise.resolve(null);

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    hub,
    close: async () => {
      clearInterval(heartbeat);
      const stop = await listening;
      await stop?.().catch(() => undefined);
      hub.close();
      // ためていた実績の数える物を書いてから止まる。
      await statBuffer.stop();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
