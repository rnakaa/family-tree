import { randomUUID } from 'node:crypto';
import type { Notice } from '@family-tree/plaza';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { env } from '../src/env.js';
import { recordStats } from '../src/services/achievements.js';
import { notify } from '../src/services/notices.js';

/**
 * 知らせの共通の仕組み（rnakaa/family-tree#31）の受信箱を、本物の PostgreSQL で確かめる。
 */
const app = createApp();
const origin = new URL(env().APP_URL).origin;

interface Account {
  id: string;
  cookie: string;
}

async function account(): Promise<Account> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `notice-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'familytree-notice';
  await auth.api.signUpEmail({ body: { email, password, name: '知らせ', locale: 'ja' } });
  const [created] = await getDb()
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));
  const response = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  return { id: created!.id, cookie };
}

async function api(path: string, who: Account, init: RequestInit = {}): Promise<Response> {
  return await app.request(`http://localhost/api/v1${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', origin, cookie: who.cookie },
  });
}

async function inbox(who: Account): Promise<{ notices: Notice[]; unread: number }> {
  return (await (await api('/plaza/notices', who)).json()) as { notices: Notice[]; unread: number };
}

afterAll(async () => {
  await closeDb();
});

describe('受信箱（#31）', () => {
  it('プレゼントが届くと相手の受信箱に入り、開けると読んだことになる', async () => {
    const giver = await account();
    const receiver = await account();
    const sent = await api('/plaza/gifts', giver, {
      method: 'POST',
      body: JSON.stringify({ to: receiver.id, item: 'straw-hat', message: 'どうぞ' }),
    });
    expect(sent.status).toBe(201);
    const { gift } = (await sent.json()) as { gift: { id: string } };

    const before = await inbox(receiver);
    expect(before.unread).toBe(1);
    expect(before.notices[0]).toMatchObject({
      kind: 'gift',
      payload: { giftId: gift.id, from: { id: giver.id } },
      readAt: null,
    });
    // 贈った人の受信箱には入らない。
    expect((await inbox(giver)).notices.filter((notice) => notice.kind === 'gift')).toHaveLength(0);

    await api(`/plaza/gifts/${gift.id}/open`, receiver, { method: 'POST' });
    const after = await inbox(receiver);
    expect(after.unread).toBe(0);
    expect(after.notices[0]?.readAt).not.toBeNull();
  });

  it('実績をとると受信箱に入る', async () => {
    const who = await account();
    await recordStats(getDb(), who.id, [{ key: 'emotes', add: 1 }]);
    const { notices, unread } = await inbox(who);
    expect(unread).toBe(1);
    expect(notices[0]).toMatchObject({
      kind: 'achievement',
      payload: { id: 'hello', tier: 'bronze', coins: 10 },
    });
  });

  it('選んだものだけ、またはぜんぶを読んだことにできる。ほかの人の知らせは読めない', async () => {
    const who = await account();
    const other = await account();
    const db = getDb();
    const first = await notify(db, who.id, 'achievement', {
      id: 'hello',
      tier: 'bronze',
      coins: 10,
    });
    await notify(db, who.id, 'achievement', { id: 'walker', tier: 'bronze', coins: 10 });
    const theirs = await notify(db, other.id, 'achievement', {
      id: 'hello',
      tier: 'bronze',
      coins: 10,
    });
    expect((await inbox(who)).unread).toBe(2);

    const one = await api('/plaza/notices/read', who, {
      method: 'POST',
      body: JSON.stringify({ ids: [first.id, theirs.id] }),
    });
    expect(await one.json()).toEqual({ unread: 1 });
    // ほかの人の知らせは、変わらない。
    expect((await inbox(other)).unread).toBe(1);

    const all = await api('/plaza/notices/read', who, {
      method: 'POST',
      body: JSON.stringify({ all: true }),
    });
    expect(await all.json()).toEqual({ unread: 0 });
  });

  it('その場かぎりの知らせ（招待）は、受信箱に入れない', async () => {
    const who = await account();
    const notice = await notify(getDb(), who.id, 'invite', {
      from: { id: 'x', name: 'だれか' },
      room: { id: 'abcdef', game: 'chess' },
    });
    expect(notice.kind).toBe('invite');
    expect((await inbox(who)).notices).toHaveLength(0);
  });
});
