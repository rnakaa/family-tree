import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { PLAZA_WS_PATH, type ServerMessage } from '@family-tree/plaza';
import { serve } from '@hono/node-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb } from '../src/db/index.js';
import { env } from '../src/env.js';
import { attachRealtime, type RealtimeHandle } from '../src/realtime/server.js';

/**
 * ひろばの WebSocket を本物のサーバーとセッションで確かめる。
 */
const app = createApp();
let server: ReturnType<typeof serve>;
let realtime: RealtimeHandle;
let base = '';
const origin = new URL(env().APP_URL).origin;

async function api(path: string, cookie: string, init: RequestInit = {}): Promise<Response> {
  return app.request(`http://localhost/api/v1${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', origin, cookie },
  });
}

async function signIn(name: string): Promise<string> {
  const email = `plaza-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'familytree-plaza';
  await auth.api.signUpEmail({ body: { email, password, name, locale: 'ja' } });
  const response = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

interface Client {
  socket: WebSocket;
  inbox: ServerMessage[];
  next<T extends ServerMessage['t']>(type: T): Promise<Extract<ServerMessage, { t: T }>>;
}

function open(headers: Record<string, string>): Promise<Client> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace('http', 'ws')}${PLAZA_WS_PATH}`, { headers });
    const inbox: ServerMessage[] = [];
    const waiters: { type: string; resolve: (message: ServerMessage) => void }[] = [];
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      const index = waiters.findIndex((waiter) => waiter.type === message.t);
      if (index >= 0) waiters.splice(index, 1)[0]!.resolve(message);
      else inbox.push(message);
    });
    socket.on('open', () =>
      resolve({
        socket,
        inbox,
        next: (type) =>
          new Promise((done) => {
            const index = inbox.findIndex((message) => message.t === type);
            if (index >= 0) done(inbox.splice(index, 1)[0] as never);
            else waiters.push({ type, resolve: done as (message: ServerMessage) => void });
          }),
      }),
    );
    socket.on('unexpected-response', (_request, response) =>
      reject(new Error(`status ${response.statusCode}`)),
    );
    socket.on('error', reject);
  });
}

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve());
  });
  realtime = attachRealtime(server as never);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await realtime.close();
  server.close();
  await closeDb();
});

describe('ひろばの WebSocket', () => {
  it('ログインしていないと入れない', async () => {
    await expect(open({ origin })).rejects.toThrow('status 401');
  });

  it('別のサイトから開かれた接続は、Cookieがあっても断る', async () => {
    const cookie = await signIn('よそ');
    await expect(open({ origin: 'https://evil.example', cookie })).rejects.toThrow('status 401');
  });

  it('2人が入ると互いが見え、歩いた位置が届く', async () => {
    const [first, second] = await Promise.all([signIn('いちろう'), signIn('はなこ')]);
    const a = await open({ origin, cookie: first });
    await a.next('hello');
    a.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    const welcomeA = await a.next('welcome');
    const b = await open({ origin, cookie: second });
    await b.next('hello');
    b.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    const welcomeB = await b.next('welcome');

    expect(welcomeB.players.map((player) => player.name)).toEqual(
      expect.arrayContaining(['いちろう', 'はなこ']),
    );
    const joined = await a.next('join');
    expect(joined.player.name).toBe('はなこ');

    const me = welcomeA.poses.find((pose) => pose[0] === welcomeA.self)!;
    a.socket.send(JSON.stringify({ t: 'move', x: me[1] + 0.3, z: me[2], r: 0, m: 1 }));
    let seen = false;
    for (let i = 0; i < 10 && !seen; i++) {
      const state = await b.next('state');
      const pose = state.poses.find((entry) => entry[0] === welcomeA.self);
      seen = !!pose && Math.abs(pose[1] - (me[1] + 0.3)) < 0.05;
    }
    expect(seen).toBe(true);

    a.socket.close();
    const left = await b.next('leave');
    expect(left.id).toBe(welcomeA.self);
    b.socket.close();
  });
});

describe('アバターの保存', () => {
  it('まだ作っていなければ既定の顔、保存すると範囲に収めて残る', async () => {
    const cookie = await signIn('つくるひと');
    const first = (await (await api('/plaza/avatar', cookie)).json()) as {
      avatar: { parts: Record<string, number> };
      saved: boolean;
    };
    expect(first.saved).toBe(false);
    expect(first.avatar.parts.eyes).toBeGreaterThanOrEqual(0);

    const put = await api('/plaza/avatar', cookie, {
      method: 'PUT',
      body: JSON.stringify({
        parts: { ...first.avatar.parts, hair: 5, eyes: 999, mouth: -3 },
        adjust: { eyeY: 4 },
        body: { height: 80, build: 20 },
      }),
    });
    expect(put.status).toBe(200);
    const saved = (await put.json()) as { avatar: { parts: Record<string, number> } };
    expect(saved.avatar.parts.hair).toBe(5);
    expect(saved.avatar.parts.eyes).toBe(39);
    expect(saved.avatar.parts.mouth).toBe(0);

    const again = (await (await api('/plaza/avatar', cookie)).json()) as {
      avatar: { parts: Record<string, number>; body: { height: number } };
      saved: boolean;
    };
    expect(again.saved).toBe(true);
    expect(again.avatar.parts.hair).toBe(5);
    expect(again.avatar.body.height).toBe(80);

    // ひろばに入ると、保存した見た目で現れる。
    const client = await open({ origin, cookie });
    await client.next('hello');
    client.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    const welcome = await client.next('welcome');
    const me = welcome.players.find((player) => player.id === welcome.self);
    expect(me?.avatar.parts.hair).toBe(5);
    client.socket.close();
  });

  it('形の違うものは受け付けない', async () => {
    const cookie = await signIn('まちがい');
    const response = await api('/plaza/avatar', cookie, {
      method: 'PUT',
      body: JSON.stringify({ parts: 'nope' }),
    });
    expect(response.status).toBe(422);
  });

  it('ログインしていないと読めない', async () => {
    const response = await app.request('http://localhost/api/v1/plaza/avatar');
    expect(response.status).toBe(401);
  });
});
