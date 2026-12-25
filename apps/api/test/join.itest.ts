import { randomUUID } from 'node:crypto';
import { and, eq, like, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { attemptSource, JOIN_LIMITS } from '../src/services/join.js';

/** 家族の合言葉での登録（/join）。 */
const app = createApp();
const run = randomUUID().slice(0, 8);
const password = 'familytree-itest';
const words = 'みどりの お茶 River ランプ 小舟';
const address = (who: string) => `join-${who}-${run}@example.com`;
let ownerId = '';
let cookie = '';

async function call(
  method: string,
  path: string,
  body?: unknown,
  { ip = '203.0.113.1', as = '', locale = 'ja' } = {},
) {
  const response = await app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: {
      'x-forwarded-for': ip,
      'x-locale': locale,
      ...(as ? { cookie: as } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

const join = (who: string, passphrase: string, options?: { ip?: string; locale?: string }) =>
  call('POST', '/join', { passphrase, name: who, email: address(who), password }, options);
const check = (passphrase: string, ip?: string) =>
  call('POST', '/join/check', { passphrase }, { ip });
const setWords = (passphrase: string) =>
  call('PUT', '/admin/join-passphrase', { passphrase }, { as: cookie });
const find = async (who: string) =>
  (
    await getDb()
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, address(who)))
  )[0];

async function signIn(who: string): Promise<string> {
  const response = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: address(who), password }),
  });
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

async function forget() {
  await getDb().execute(sql`delete from "rateLimit"`);
  await getDb().delete(schema.loginAttempt).where(eq(schema.loginAttempt.email, 'join-passphrase'));
}

beforeAll(async () => {
  await forget();
  const created = await auth.api.signUpEmail({
    body: { email: address('owner'), password, name: 'owner', locale: 'ja' },
  });
  ownerId = created.user.id;
  await getDb().update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, ownerId));
  cookie = await signIn('owner');
});

beforeEach(async () => {
  await forget();
  expect((await setWords(words)).status).toBe(200);
});

afterAll(async () => {
  await getDb().delete(schema.joinPassphrase);
  await getDb()
    .delete(schema.user)
    .where(like(schema.user.email, `join-%-${run}@example.com`));
  await forget();
  await closeDb();
});

describe('合言葉を決める', () => {
  it('弱いものは断り、いまの合言葉はそのまま残る', async () => {
    for (const weak of ['familytree', 'aaaaaaaaaaaaaaaaaaaaaa', '1234567890123456789']) {
      expect((await setWords(weak)).status, weak).toBe(400);
    }
    expect((await check(words)).status).toBe(200);
  });

  it('もとの言葉は、応答・DB・履歴のどこにも残らない', async () => {
    const status = await call('GET', '/admin/join-passphrase', undefined, { as: cookie });
    expect(JSON.parse(status.text)).toMatchObject({ active: true, updatedBy: 'owner' });
    const [row] = await getDb().select().from(schema.joinPassphrase);
    expect(row!.hash).toMatch(/^\$argon2id\$/);
    const log = await getDb()
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityType, 'join_passphrase'));
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((entry) => entry.before === null && entry.after === null)).toBe(true);
    const settings = await call('GET', '/settings', undefined, { as: cookie });
    expect(status.text + settings.text + JSON.stringify([row, log])).not.toMatch(/お茶|ランプ/);
    expect(status.text + settings.text).not.toContain('argon2');
  });
});

describe('合言葉で登録する', () => {
  it('打ち方が少し違っても入れて、編集者・人物とつながらない形で始まる', async () => {
    const result = await join('mika', '  みどりのお茶　ｒｉｖｅｒ ﾗﾝﾌﾟ　小舟 ', { locale: 'ru' });
    expect(result.status).toBe(201);
    const mika = (await find('mika'))!;
    expect(mika).toMatchObject({ role: 'editor', personId: null, locale: 'ru' });
    const [log] = await getDb()
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityType, 'user'), eq(schema.auditLog.entityId, mika.id)));
    expect(log?.after).toMatchObject({ role: 'editor', via: 'join' });

    const [notice] = await getDb()
      .select()
      .from(schema.plazaNotices)
      .where(and(eq(schema.plazaNotices.userId, ownerId), eq(schema.plazaNotices.kind, 'joined')));
    expect(notice?.payload).toEqual({
      member: { id: mika.id, name: 'mika' },
    });
  });

  it('登録してすぐ、人物を足して直し、写真も載せられる。管理の口には入れない', async () => {
    expect((await join('writer', words)).status).toBe(201);
    const as = await signIn('writer');
    const added = await call('POST', '/persons', { given: '合言葉', family: '点検' }, { as });
    expect(added.status).toBe(201);
    const { id } = JSON.parse(added.text) as { id: string };
    try {
      const edited = await call('PATCH', `/persons/${id}`, { isLiving: false, version: 1 }, { as });
      expect(edited.status).toBe(200);

      const image = await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#c33' },
      })
        .jpeg()
        .toBuffer();
      const slot = await call(
        'POST',
        '/photos/upload-url',
        { contentType: 'image/jpeg', contentLength: image.byteLength },
        { as },
      );
      expect(slot.status).toBe(201);
      const { photoId } = JSON.parse(slot.text) as { photoId: string };
      const sent = await app.request(`http://localhost/api/v1/photos/${photoId}/raw`, {
        method: 'PUT',
        headers: { cookie: as, 'content-type': 'image/jpeg' },
        body: new Uint8Array(image),
      });
      expect(sent.status).toBe(200);
      // 自分とつながっていない人のページにも載せられる。
      const placed = await call('POST', `/photos/${photoId}/complete`, { personId: id }, { as });
      expect(placed.status).toBe(200);
      const detail = await call('GET', `/persons/${id}`, undefined, { as });
      expect(detail.text).toContain(photoId);

      const me = (await find('writer'))!.id;
      for (const [method, path, body] of [
        ['GET', '/admin/users'],
        ['PATCH', `/admin/users/${me}`, { role: 'admin' }],
        ['GET', '/admin/status'],
        ['GET', '/admin/plaza/economy'],
        ['GET', '/admin/join-passphrase'],
        ['PUT', '/admin/join-passphrase', { passphrase: words }],
      ] as const) {
        expect((await call(method, path, body, { as })).status, `${method} ${path}`).toBe(403);
      }
      expect((await find('writer'))!.role).toBe('editor');
    } finally {
      await call('DELETE', `/persons/${id}`, undefined, { as: cookie });
    }
  });

  it('権限や人物を、いっしょに送っても効かない', async () => {
    const result = await call('POST', '/join', {
      passphrase: words,
      name: 'sneaky',
      email: address('sneaky'),
      password,
      role: 'owner',
      personId: randomUUID(),
    });
    expect(result.status).toBe(201);
    expect(await find('sneaky')).toMatchObject({ role: 'editor', personId: null });
  });

  it('違う合言葉では作れず、決まっていないときと同じ返事をする', async () => {
    const wrong = await join('wrong', 'みどりの お茶 River ランプ 大舟');
    expect(wrong.status).toBe(400);
    expect(await find('wrong')).toBeUndefined();
    expect((await check('まったく 違う ことば ですよ ね')).text).toBe(wrong.text);

    await call('DELETE', '/admin/join-passphrase', undefined, { as: cookie });
    const stopped = await join('stopped', words);
    expect(stopped).toEqual(wrong);
    expect((await check(words)).text).toBe(wrong.text);
    expect(await find('stopped')).toBeUndefined();
  });

  it('登録ずみのメールアドレスかどうかは、合言葉が正しい人にしか言わない', async () => {
    expect((await join('owner', 'でたらめな 言葉を ならべて みた')).text).not.toContain('登録され');
    const taken = await join('owner', words);
    expect(taken.status).toBe(400);
    expect(taken.text).toContain('もう登録されています');
    expect(await find('owner')).toMatchObject({ role: 'owner' });
  });

  it('確かめたあとで合言葉が変わったら、前の合言葉では登録できない', async () => {
    expect((await check(words)).status).toBe(200);
    expect((await setWords('new words for our big family')).status).toBe(200);
    expect((await join('late', words)).status).toBe(400);
    expect(await find('late')).toBeUndefined();
    expect((await join('late', 'New words for our big family')).status).toBe(201);
  });

  it('登録しているさなかに止めたら、作りかけのアカウントは残らない', async () => {
    const signUp = auth.api.signUpEmail;
    const spy = vi.spyOn(auth.api, 'signUpEmail').mockImplementation((async (
      input: Parameters<typeof signUp>[0],
    ) => {
      const created = await signUp(input);
      await getDb().delete(schema.joinPassphrase);
      return created;
    }) as never);
    expect((await join('race', words)).status).toBe(400);
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
    expect(await find('race')).toBeUndefined();
  });

  it('自由登録は、合言葉があっても閉じたまま', async () => {
    const response = await app.request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address('free'), password, name: 'free', passphrase: words }),
    });
    expect(response.status).toBe(403);
    expect(await find('free')).toBeUndefined();
  });
});

describe('当てずっぽうを止める', () => {
  it('同じ接続元からは10回まで。同時に送っても越えられず、正しい合言葉でも待つ', async () => {
    const results = await Promise.all(
      Array.from({ length: 16 }, (_, index) => check(`でたらめ その ${index} ことば なにか`)),
    );
    const count = (status: number) => results.filter((result) => result.status === status).length;
    expect(count(400)).toBe(JOIN_LIMITS.perSource);
    expect(count(429)).toBe(16 - JOIN_LIMITS.perSource);
    expect((await join('blocked', words)).status).toBe(429);
    expect(await find('blocked')).toBeUndefined();
    // ほかの家からは、そのまま入れる。
    expect((await check(words, '203.0.113.2')).status).toBe(200);
  });

  it('接続元を変えながら試しても、全体で止まる', async () => {
    await getDb()
      .insert(schema.loginAttempt)
      .values(
        Array.from({ length: JOIN_LIMITS.total }, (_, index) => ({
          id: randomUUID(),
          email: 'join-passphrase',
          ipAddress: `198.51.100.${index}`,
          succeeded: false,
        })),
      );
    expect((await check(words, '203.0.113.9')).status).toBe(429);
    // 1時間より前の間違いは、数えない。
    await getDb()
      .update(schema.loginAttempt)
      .set({ createdAt: new Date(Date.now() - 61 * 60 * 1000) })
      .where(eq(schema.loginAttempt.email, 'join-passphrase'));
    expect((await check(words, '203.0.113.9')).status).toBe(200);
  });

  it('正しく入れた分は数えない（家族がみんなで登録しても止まらない）', async () => {
    for (let index = 0; index < JOIN_LIMITS.perSource + 2; index++) {
      expect((await check(words)).status).toBe(200);
    }
  });

  it('IPv6 は、1軒分のまとまりで数える', () => {
    expect(attemptSource('2001:db8:1:2:aaaa::1')).toBe(attemptSource('2001:DB8:1:2:bbbb:0:0:2'));
    expect(attemptSource('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(attemptSource('2001:db8:1:3::1')).not.toBe(attemptSource('2001:db8:1:2::1'));
    expect(attemptSource('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(attemptSource('192.0.2.1')).toBe('192.0.2.1');
    expect(attemptSource(null)).toBe('unknown');
  });
});
