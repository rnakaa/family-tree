import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { PLAZA_WS_PATH, type ServerMessage } from '@family-tree/plaza';
import { serve } from '@hono/node-server';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import { attachRealtime, type RealtimeHandle } from '../src/realtime/server.js';
import { grantCoins, spendCoins } from '../src/services/coins.js';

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
  // 何人もログインするので、IP単位の連打よけ（rateLimit）に引っかからないよう数え直す。
  await getDb().execute(sql`delete from "rateLimit"`);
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

describe('コインの知らせ（#22）', () => {
  it('別のところでコインが増えたり減ったりすると、ひろばの画面に残高が届く', async () => {
    const cookie = await signIn('こいん');
    const me = (await (await api('/me', cookie)).json()) as { id: string };
    const client = await open({ origin, cookie });
    await client.next('hello');
    await grantCoins(getDb(), me.id, 30, 'daily');
    expect(await client.next('wallet')).toEqual({
      t: 'wallet',
      balance: 30,
      delta: 30,
      reason: 'daily',
    });
    await spendCoins(getDb(), me.id, 12, 'purchase');
    expect(await client.next('wallet')).toMatchObject({ balance: 18, delta: -12 });
    client.socket.close();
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

describe('プレゼントときせかえ', () => {
  /** 名前で、贈れる相手のIDを探す。 */
  async function idOf(cookie: string, name: string): Promise<string> {
    const response = await api('/plaza/gift-recipients', cookie);
    const { people } = (await response.json()) as { people: { id: string; name: string }[] };
    return people.find((person) => person.name === name)!.id;
  }

  const gift = (cookie: string, body: object) =>
    api('/plaza/gifts', cookie, { method: 'POST', body: JSON.stringify(body) });

  it('1日1回だけ贈れる。同じ日の2回目は、同時に押しても断る', async () => {
    const tag = randomUUID().slice(0, 6);
    const [giver, receiver] = await Promise.all([signIn(`贈る人${tag}`), signIn(`もらう人${tag}`)]);
    const to = await idOf(giver, `もらう人${tag}`);

    const before = await (await api('/plaza/wardrobe', giver)).json();
    expect(before.today.sent).toBeNull();

    const first = await gift(giver, { to, item: 'straw-hat', message: 'おめでとう！' });
    expect(first.status).toBe(201);
    const second = await gift(giver, { to, item: 'tee-coral' });
    expect(second.status).toBe(409);
    expect((await second.json()).error.code).toBe('gift_limit');

    const after = await (await api('/plaza/wardrobe', giver)).json();
    expect(after.today.sent.to.id).toBe(to);
    expect(new Date(after.today.resetAt).getTime()).toBeGreaterThan(Date.now());

    // 同時に2つ送っても、通るのは1つだけ（DBの一意制約）。
    const racer = await signIn(`急ぐ人${tag}`);
    const results = await Promise.all([
      gift(racer, { to, item: 'straw-hat' }),
      gift(racer, { to, item: 'tee-coral' }),
    ]);
    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
    expect((await (await api('/plaza/wardrobe', receiver)).json()).inbox).toHaveLength(2);
  });

  it('自分あて・レア・知らない品物・知らない相手には贈れない', async () => {
    const tag = randomUUID().slice(0, 6);
    const giver = await signIn(`試す人${tag}`);
    await signIn(`相手${tag}`);
    const to = await idOf(giver, `相手${tag}`);
    const selfId = (await (await open({ origin, cookie: giver })).next('hello')).self;
    expect((await gift(giver, { to: selfId, item: 'straw-hat' })).status).toBe(400);
    expect((await gift(giver, { to, item: 'crown-gold' })).status).toBe(422);
    expect((await gift(giver, { to, item: 'nope' })).status).toBe(422);
    expect((await gift(giver, { to: 'someone-else', item: 'straw-hat' })).status).toBe(404);
    // 断られた分は数えない。
    expect((await gift(giver, { to, item: 'straw-hat' })).status).toBe(201);
  });

  it('開けると中身がクローゼットに入り、着られる。持っていない服は着られない', async () => {
    const tag = randomUUID().slice(0, 6);
    const [giver, receiver] = await Promise.all([signIn(`あげる${tag}`), signIn(`うけとる${tag}`)]);
    await gift(giver, { to: await idOf(giver, `うけとる${tag}`), item: 'ribbon-pink' });

    const wardrobe = await (await api('/plaza/wardrobe', receiver)).json();
    expect(wardrobe.owned).not.toContain('ribbon-pink');
    const [pending] = wardrobe.inbox;
    expect(pending.from.name).toBe(`あげる${tag}`);
    expect(pending).not.toHaveProperty('item');

    // ほかの人は開けられない。
    expect((await api(`/plaza/gifts/${pending.id}/open`, giver, { method: 'POST' })).status).toBe(
      404,
    );
    const opened = await api(`/plaza/gifts/${pending.id}/open`, receiver, { method: 'POST' });
    expect(await opened.json()).toEqual({ item: 'ribbon-pink' });

    const after = await (await api('/plaza/wardrobe', receiver)).json();
    expect(after.owned).toContain('ribbon-pink');
    expect(after.inbox).toHaveLength(0);

    const saved = await api('/plaza/avatar', receiver, {
      method: 'PUT',
      body: JSON.stringify({ parts: {}, outfit: { hat: 'ribbon-pink', accessory: 'wings-angel' } }),
    });
    const { avatar } = await saved.json();
    expect(avatar.outfit.hat).toBe('ribbon-pink');
    expect(avatar.outfit.accessory).toBeNull();
  });

  it('広場にいる相手には、その場で箱が落ち、開けると中身がみんなに見える', async () => {
    const tag = randomUUID().slice(0, 6);
    const [giver, receiver] = await Promise.all([signIn(`サンタ${tag}`), signIn(`こども${tag}`)]);
    const a = await open({ origin, cookie: giver });
    const b = await open({ origin, cookie: receiver });
    const bId = (await b.next('hello')).self;
    await a.next('hello');
    a.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    b.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    await a.next('welcome');
    await b.next('welcome');

    const response = await gift(giver, { to: bId, item: 'party-hat', message: 'やあ' });
    const { gift: sent } = await response.json();
    const [dropA, dropB] = await Promise.all([a.next('gift-drop'), b.next('gift-drop')]);
    expect(dropB.gift).toEqual({ id: sent.id, from: sent.from, to: bId, message: 'やあ' });
    expect(dropA.gift.id).toBe(sent.id);
    expect(dropA.landed).toBe(false);

    await api(`/plaza/gifts/${sent.id}/open`, receiver, { method: 'POST' });
    const [openA, openB] = await Promise.all([a.next('gift-open'), b.next('gift-open')]);
    expect(openA.item).toBe('party-hat');
    expect(openB.to).toBe(bId);
    a.socket.close();
    b.socket.close();
  });

  it('広場にいなかった人には、次に広場へ来たときに落ちてくる', async () => {
    const tag = randomUUID().slice(0, 6);
    const [giver, receiver] = await Promise.all([signIn(`るす${tag}`), signIn(`あとで${tag}`)]);
    await gift(giver, { to: await idOf(giver, `あとで${tag}`), item: 'scarf-mustard' });
    const b = await open({ origin, cookie: receiver });
    await b.next('hello');
    b.socket.send(JSON.stringify({ t: 'where', where: 'plaza' }));
    const drop = await b.next('gift-drop');
    expect(drop.gift.from.name).toBe(`るす${tag}`);
    b.socket.close();
  });
});

describe('季節と誕生日の飾り', () => {
  it('季節とお正月は日付で変わる。形のおかしい日付は断る', async () => {
    const cookie = await signIn('こよみ');
    const decor = async (date: string) =>
      (await (await api(`/plaza/decor?date=${date}`, cookie)).json()).decor;
    expect((await decor('2031-04-05')).season).toBe('spring');
    expect((await decor('2031-08-05')).season).toBe('summer');
    expect((await decor('2031-10-05')).season).toBe('autumn');
    expect(await decor('2031-01-02')).toMatchObject({ season: 'winter', newYear: true });
    expect((await api('/plaza/decor?date=nope', cookie)).status).toBe(400);
  });

  it('誕生日は、生きている家族だけ。亡くなった方・消した人には反応しない', async () => {
    const tag = randomUUID().slice(0, 6);
    const cookie = await signIn(`たんじょう${tag}`);
    const db = getDb();
    const birth = (year: number) => ({
      year,
      month: 12,
      day: 29,
      qualifier: 'exact' as const,
      calendar: 'gregorian' as const,
    });
    const [living, passed, dated, removed] = await db
      .insert(schema.persons)
      .values([
        { givenName: `いきてる${tag}`, birthDate: birth(1990), isLiving: true },
        { givenName: `なくなった${tag}`, birthDate: birth(1920), isLiving: false },
        {
          givenName: `没年あり${tag}`,
          birthDate: birth(1930),
          isLiving: true,
          deathDate: birth(2001),
        },
        {
          givenName: `消した${tag}`,
          birthDate: birth(1980),
          isLiving: true,
          deletedAt: new Date(),
        },
      ])
      .returning({ id: schema.persons.id });
    // いきている人は、アカウントにつながっている（アバターに王冠）。
    const me = (await (await api('/me', cookie)).json()) as { id: string };
    await db.update(schema.user).set({ personId: living!.id }).where(eq(schema.user.id, me.id));

    const { decor } = await (await api('/plaza/decor?date=2031-12-29', cookie)).json();
    const ours = decor.birthdays.filter((entry: { personId: string }) =>
      [living, passed, dated, removed].some((row) => row!.id === entry.personId),
    );
    expect(ours).toEqual([{ personId: living!.id, name: `いきてる${tag}`, userId: me.id }]);
    const other = await (await api('/plaza/decor?date=2031-12-28', cookie)).json();
    expect(
      other.decor.birthdays.some((entry: { personId: string }) => entry.personId === living!.id),
    ).toBe(false);
  });
});
