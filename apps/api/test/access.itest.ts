import { randomUUID } from 'node:crypto';
import type { Role } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth, createResetLink } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';

/**
 * 公開前の安全確認：だれが、どの口を使えるか。
 * 口（ルート）は app から洗い出すので、口を足したら、下の表に書くまでテストが落ちる。
 */
const app = createApp();
const password = 'familytree-itest';
const run = randomUUID().slice(0, 8);

/** ログインしなくても使える口。ここに足すときは、家族の情報を返さないことを必ず確かめる。 */
const open = [
  'GET /healthz',
  'GET /readyz',
  'GET /api/v1/invitations/lookup',
  'POST /api/v1/invitations/accept',
  'POST /api/v1/join',
  'POST /api/v1/join/check',
  'POST /api/v1/auth-help/login-delay',
  'POST /api/v1/auth-help/password-check',
  'POST /api/v1/auth-help/redeem-code',
];

/** 権限が要る口と、いちばん弱い役割。 */
const restricted: Record<string, Role> = {
  'POST /api/v1/invitations': 'editor',
  'GET /api/v1/invitations': 'admin',
  'DELETE /api/v1/invitations/:id': 'admin',
  'PATCH /api/v1/settings': 'owner',
  'GET /api/v1/admin/users': 'admin',
  'PATCH /api/v1/admin/users/:id': 'admin',
  'POST /api/v1/admin/users/:id/reset-link': 'admin',
  'POST /api/v1/admin/users/:id/coins': 'owner',
  'POST /api/v1/admin/users/:id/items': 'owner',
  'GET /api/v1/admin/plaza/economy': 'admin',
  'PUT /api/v1/admin/plaza/config': 'owner',
  'GET /api/v1/admin/join-passphrase': 'owner',
  'PUT /api/v1/admin/join-passphrase': 'owner',
  'DELETE /api/v1/admin/join-passphrase': 'owner',
  'POST /api/v1/admin/backup': 'owner',
  'GET /api/v1/admin/status': 'admin',
  'GET /api/v1/audit': 'editor',
  'POST /api/v1/audit/:id/revert': 'editor',
  'POST /api/v1/audit/revert': 'editor',
  'POST /api/v1/import/gedcom': 'admin',
  'POST /api/v1/persons': 'editor',
  'POST /api/v1/me/person': 'editor',
  'GET /api/v1/persons/deleted': 'editor',
  'DELETE /api/v1/persons/:id': 'editor',
  'POST /api/v1/persons/:id/restore': 'editor',
  'POST /api/v1/persons/:id/relations': 'editor',
  'POST /api/v1/persons/:id/parents': 'editor',
  'PUT /api/v1/persons/:id/burial': 'editor',
  'POST /api/v1/unions': 'editor',
  'PATCH /api/v1/unions/:id': 'editor',
  'DELETE /api/v1/unions/:id': 'editor',
  'POST /api/v1/unions/:id/children': 'editor',
  'PATCH /api/v1/unions/:id/children': 'editor',
  'PATCH /api/v1/unions/:id/children/:childId': 'editor',
  'DELETE /api/v1/unions/:id/children/:childId': 'editor',
  'POST /api/v1/questions': 'admin',
  'PATCH /api/v1/questions/:id': 'admin',
  'DELETE /api/v1/plaza/effects/:id': 'owner',
};

/** 自分のページだけ直せる口（閲覧者がほかの人の id で呼ぶと断る）。 */
const ownPageOnly = [
  'PATCH /api/v1/persons/:id',
  'PUT /api/v1/persons/:id/avatar',
  'POST /api/v1/persons/:id/contacts',
  'POST /api/v1/persons/:id/facts',
  'PATCH /api/v1/persons/:id/photos',
  'DELETE /api/v1/persons/:id/photos/:photoId',
];

/** 家族ならだれでも使える口。 */
const everyone = [
  'GET /api/v1/me',
  'PATCH /api/v1/me',
  'GET /api/v1/me/sessions',
  'DELETE /api/v1/me/sessions/:id',
  'GET /api/v1/me/onboarding',
  'PUT /api/v1/me/onboarding/:tourId',
  // 家系図の中の自分（自分のつながりだけ。id は受け取らない）。
  'GET /api/v1/me/person/taken',
  'PUT /api/v1/me/person',
  'DELETE /api/v1/me/person',
  'GET /api/v1/openapi.json',
  'GET /api/v1/docs',
  'GET /api/v1/tree',
  'GET /api/v1/timeline',
  'GET /api/v1/search',
  'GET /api/v1/kinship',
  'GET /api/v1/settings',
  'GET /api/v1/events',
  'GET /api/v1/export/gedcom',
  'GET /api/v1/persons/:id',
  'GET /api/v1/persons/:id/answers',
  'POST /api/v1/persons/:id/answers',
  // 自分の書いたもの・自分の人物の項目だけ（中で確かめる）。
  'PATCH /api/v1/answers/:id',
  'DELETE /api/v1/answers/:id',
  'PATCH /api/v1/contacts/:id',
  'DELETE /api/v1/contacts/:id',
  'PATCH /api/v1/facts/:id',
  'DELETE /api/v1/facts/:id',
  'PATCH /api/v1/photos/:id',
  'POST /api/v1/photos/upload-url',
  'POST /api/v1/photos/:id/complete',
  'PUT /api/v1/photos/:id/raw',
  'GET /api/v1/media',
  'GET /api/v1/places',
  'POST /api/v1/places',
  'GET /api/v1/places/map',
  'GET /api/v1/places/search',
  'GET /api/v1/questions',
  'GET /api/v1/questions/today',
  'GET /api/v1/questions/:id/answers',
  'POST /api/v1/questions/:id/ask',
];

const routes = [
  ...new Set(
    app.routes
      .filter((route) => !route.path.includes('*') && route.method !== 'ALL')
      .map((route) => `${route.method} ${route.path}`),
  ),
];

const cookies = new Map<string, string>();
const ids = new Map<string, string>();
const address = (who: string) => `access-${who}-${run}@example.com`;

async function call(
  who: string | null,
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {},
): Promise<Response> {
  const headers = new Headers(extra);
  if (who) headers.set('cookie', cookies.get(who)!);
  if (body !== undefined) headers.set('content-type', 'application/json');
  return app.request(`http://localhost${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(email: string): Promise<Response> {
  return call(null, 'POST', '/api/auth/sign-in/email', { email, password });
}

async function member(who: string, role: Role, personId: string | null = null): Promise<void> {
  const created = await auth.api.signUpEmail({
    body: { email: address(who), password, name: who, locale: 'ja' },
  });
  await getDb()
    .update(schema.user)
    .set({ role, personId })
    .where(eq(schema.user.id, created.user.id));
  ids.set(who, created.user.id);
  const response = await signIn(address(who));
  expect(response.status).toBe(200);
  cookies.set(
    who,
    response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; '),
  );
}

async function person(given: string): Promise<string> {
  const response = await call('owner', 'POST', '/api/v1/persons', { given, family: '点検' });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

const fill = (path: string) => path.replace(/:[A-Za-z]+/g, () => randomUUID());
let self = '';
let other = '';

beforeAll(async () => {
  await getDb().execute(sql`delete from "rateLimit"`);
  await member('owner', 'owner');
  self = await person('本人');
  other = await person('ほかの人');
  await member('admin', 'admin');
  await member('editor', 'editor');
  await member('viewer', 'viewer', self);
});

afterAll(async () => {
  await getDb()
    .delete(schema.user)
    .where(inArray(schema.user.id, [...ids.values()]));
  await getDb().execute(sql`delete from "rateLimit"`);
  await closeDb();
});

describe('口の洗い出し', () => {
  it('どの口も、だれが使えるかを決めてある', () => {
    const listed = new Set([...open, ...Object.keys(restricted), ...ownPageOnly, ...everyone]);
    const unknown = routes.filter((route) => !listed.has(route) && !route.includes('/plaza/'));
    expect(unknown).toEqual([]);
    expect(routes.length).toBeGreaterThan(100);
  });

  it('ログインしていないと、決めた口のほかは、すべて 401', async () => {
    const leaks: string[] = [];
    for (const route of routes) {
      if (open.includes(route)) continue;
      const [method, path] = route.split(' ') as [string, string];
      const response = await call(null, method, fill(path), method === 'GET' ? undefined : {});
      if (response.status !== 401) leaks.push(`${route} → ${response.status}`);
    }
    expect(leaks).toEqual([]);
  });

  it('でたらめな Cookie や、止められた人の Cookie でも通らない', async () => {
    const response = await app.request('http://localhost/api/v1/tree', {
      headers: { cookie: 'family_tree.session_token=abc.def' },
    });
    expect(response.status).toBe(401);
  });

  it('書き方を変えても、ログインの壁を越えられない', async () => {
    for (const path of [
      '/api/v1//tree',
      '/api//v1/tree',
      '/api/v1/tree/',
      '/api/v1/%74ree',
      '/api/v1/./tree',
      '/api/v1/invitations/../tree',
      '/API/v1/tree',
      '/api/v1/tree%0a',
      '/api\\v1\\tree',
    ]) {
      const response = await app.request(`http://localhost${path}`);
      expect([401, 404], path).toContain(response.status);
    }
  });

  it('権限の要る口は、足りない人には 403', async () => {
    const wrong: string[] = [];
    for (const [route, minimum] of Object.entries(restricted)) {
      expect(routes, route).toContain(route);
      const [method, path] = route.split(' ') as [string, string];
      for (const role of ['viewer', 'editor', 'admin'] as const) {
        if (roleAtLeast(role, minimum)) continue;
        const response = await call(role, method, fill(path), method === 'GET' ? undefined : {});
        if (response.status !== 403) wrong.push(`${role}: ${route} → ${response.status}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('閲覧者は、自分のページだけ直せる', () => {
  it('ほかの人のページは直せない', async () => {
    const wrong: string[] = [];
    for (const route of ownPageOnly) {
      const [method, path] = route.split(' ') as [string, string];
      const target = path.replace(':id', other).replace(':photoId', randomUUID());
      const response = await call('viewer', method, target, {});
      if (![403, 404].includes(response.status)) wrong.push(`${route} → ${response.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it('自分の権限や、つながる人物は変えられない', async () => {
    await call('viewer', 'PATCH', '/api/v1/me', { role: 'owner', personId: other, locale: 'en' });
    await call('viewer', 'POST', '/api/auth/update-user', { role: 'owner', personId: other });
    const [row] = await getDb()
      .select()
      .from(schema.user)
      .where(eq(schema.user.id, ids.get('viewer')!));
    expect(row).toMatchObject({ role: 'viewer', personId: self });
  });

  it('写真は、自分が上げたものを、自分のページにだけ載せられる', async () => {
    const upload = async (who: string) => {
      const response = await call(who, 'POST', '/api/v1/photos/upload-url', {
        contentType: 'image/jpeg',
        contentLength: 10,
      });
      expect(response.status).toBe(201);
      return ((await response.json()) as { photoId: string }).photoId;
    };
    const mine = await upload('viewer');
    const theirs = await upload('editor');
    const complete = (id: string, body: unknown) =>
      call('viewer', 'POST', `/api/v1/photos/${id}/complete`, body);
    expect((await complete(mine, { personId: other, setAsAvatar: true })).status).toBe(403);
    expect((await complete(theirs, { personId: self, caption: '書きかえ' })).status).toBe(403);
    expect((await complete(mine, { personId: self })).status).toBe(200);
    expect((await call('viewer', 'PUT', `/api/v1/photos/${theirs}/raw`, { x: 1 })).status).toBe(
      403,
    );
  });
});

describe('公開範囲をしぼった連絡先', () => {
  it('編集者には、画面でも履歴でも見えず、書き直しても見られない', async () => {
    const created = await call('viewer', 'POST', `/api/v1/persons/${self}/contacts`, {
      kind: 'phone',
      value: '000-secret-000',
      visibility: 'private',
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };

    const detail = await (await call('editor', 'GET', `/api/v1/persons/${self}`)).text();
    expect(detail).not.toContain('000-secret-000');
    const history = async (who: string) =>
      (await call(who, 'GET', '/api/v1/audit?limit=200')).text();
    expect(await history('editor')).not.toContain('000-secret-000');
    expect(await history('admin')).toContain('000-secret-000');
    const patched = await call('editor', 'PATCH', `/api/v1/contacts/${id}`, {
      visibility: 'family',
    });
    expect(patched.status).toBe(404);
    expect((await call('editor', 'DELETE', `/api/v1/contacts/${id}`)).status).toBe(404);
  });

  it('招待した相手のメールアドレスは、編集者の履歴に出ない', async () => {
    const guest = `guest-${run}@example.com`;
    const invited = await call('admin', 'POST', '/api/v1/invitations', {
      email: guest,
      sendEmail: false,
    });
    expect(invited.status).toBe(201);
    expect(await (await call('editor', 'GET', '/api/v1/audit?limit=200')).text()).not.toContain(
      guest,
    );
  });
});

describe('オーナーは、管理者からも守る', () => {
  it('管理者は、オーナーの権限・利用停止・再設定リンクに触れない', async () => {
    const owner = ids.get('owner')!;
    for (const patch of [{ role: 'viewer' }, { disabled: true }, { personId: other }]) {
      expect((await call('admin', 'PATCH', `/api/v1/admin/users/${owner}`, patch)).status).toBe(
        403,
      );
    }
    expect((await call('admin', 'POST', `/api/v1/admin/users/${owner}/reset-link`)).status).toBe(
      403,
    );
  });

  it('管理者は、オーナーの招待を作れない。編集者が招けるのは、編集者と閲覧者だけ', async () => {
    const invite = (who: string, role: Role) =>
      call(who, 'POST', '/api/v1/invitations', { role, sendEmail: false });
    expect((await invite('admin', 'owner')).status).toBe(400);
    expect((await invite('editor', 'owner')).status).toBe(400);
    expect((await invite('editor', 'admin')).status).toBe(400);
    expect((await invite('editor', 'editor')).status).toBe(201);
    expect((await invite('editor', 'viewer')).status).toBe(201);
    expect((await invite('owner', 'owner')).status).toBe(201);
  });

  it('自分を止めて、だれも入れなくすることはできない', async () => {
    const owner = ids.get('owner')!;
    expect(
      (await call('owner', 'PATCH', `/api/v1/admin/users/${owner}`, { disabled: true })).status,
    ).toBe(400);
  });
});

describe('自由登録', () => {
  it('どの書き方でも塞がっている', async () => {
    const email = `stranger-${run}@example.com`;
    for (const path of [
      '/api/auth/sign-up/email',
      '/api/auth/sign-up/email/',
      '/api/auth//sign-up/email',
      '/api/auth/%73ign-up/email',
      '/api/auth/./sign-up/email',
      '/api/auth/sign-up%2Femail',
      '/api/auth/x/../sign-up/email',
    ]) {
      const response = await call(null, 'POST', path, { email, password, name: 'x' });
      expect(response.status, path).toBeGreaterThanOrEqual(400);
    }
    const rows = await getDb().select().from(schema.user).where(eq(schema.user.email, email));
    expect(rows).toEqual([]);
  });
});

describe('招待リンク', () => {
  const invite = async () => {
    const response = await call('owner', 'POST', '/api/v1/invitations', { sendEmail: false });
    const body = (await response.json()) as Record<string, string>;
    expect(body.tokenHash).toBeUndefined();
    // 権限を選ばなければ、編集者の招待になる。
    expect(body.role).toBe('editor');
    return { id: body.id!, token: body.url!.split('/').at(-1)! };
  };
  const accept = (token: string, name: string) =>
    call(null, 'POST', '/api/v1/invitations/accept', {
      token,
      name,
      password,
      email: address(name),
    });

  afterAll(async () => {
    await getDb().execute(
      sql`delete from "user" where email like ${`access-guest%-${run}@example.com`}`,
    );
  });

  it('同時に送っても、1つのリンクで作れるのは1人だけ', async () => {
    const { token } = await invite();
    const results = await Promise.all([1, 2, 3, 4].map((n) => accept(token, `guest${n}`)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 400, 400, 400]);
    const made = await getDb()
      .select({ role: schema.user.role })
      .from(schema.user)
      .where(like(schema.user.email, `access-guest%-${run}@example.com`));
    expect(made).toEqual([{ role: 'editor' }]);
    expect((await accept(token, 'guest9')).status).toBe(400);
    expect((await call(null, 'GET', `/api/v1/invitations/lookup?token=${token}`)).status).toBe(404);
  });

  it('期限が切れたもの・取り消したものは使えない', async () => {
    const expired = await invite();
    await getDb()
      .update(schema.invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.invitations.id, expired.id));
    expect((await accept(expired.token, 'guest5')).status).toBe(400);
    const revoked = await invite();
    await call('owner', 'DELETE', `/api/v1/invitations/${revoked.id}`);
    expect((await accept(revoked.token, 'guest6')).status).toBe(400);
  });

  it('もう登録されたメールなら断り、招待はまだ使える', async () => {
    const { token } = await invite();
    const taken = await call(null, 'POST', '/api/v1/invitations/accept', {
      token,
      name: 'x',
      password,
      email: address('viewer'),
    });
    expect(taken.status).toBe(400);
    expect((await accept(token, 'guest7')).status).toBe(201);
  });
});

describe('総当たりへの備え', () => {
  const from = (ip: string) => ({ 'x-forwarded-for': ip });

  it('6桁コードは、間違えすぎると、正しくても受け付けない', async () => {
    const email = address('viewer');
    const { hashToken } = await import('../src/auth.js');
    await getDb()
      .insert(schema.resetCodes)
      .values({
        id: randomUUID(),
        email,
        codeHash: hashToken('123456'),
        token: 'itest-token',
        expiresAt: new Date(Date.now() + 60_000),
      });
    const redeem = (code: string, ip: string) =>
      call(null, 'POST', '/api/v1/auth-help/redeem-code', { email, code }, from(ip));
    // 接続元を変えながらでも、アカウントごとに数える。
    for (let n = 0; n < 10; n++) {
      const response = await redeem('000000', `198.51.100.${n}`);
      expect(await response.json()).toEqual({ ok: false });
    }
    expect(await (await redeem('123456', '198.51.100.99')).json()).toEqual({ ok: false });
  });

  it('ログイン前の口は、接続元ごとに回数を止める', async () => {
    const lookup = (ip: string) =>
      call(null, 'GET', `/api/v1/invitations/lookup?token=${'x'.repeat(43)}`, undefined, from(ip));
    const statuses = [];
    for (let n = 0; n < 32; n++) statuses.push((await lookup('203.0.113.5')).status);
    expect(statuses.filter((s) => s === 429).length).toBe(2);
    expect((await lookup('203.0.113.6')).status).toBe(404);
  });

  it('ログインの連打は、接続元ごとに止まる', async () => {
    const statuses = [];
    for (let n = 0; n < 22; n++) {
      const response = await call(
        null,
        'POST',
        '/api/auth/sign-in/email',
        { email: `nobody${n}-${run}@example.com`, password: 'wrong-password' },
        from('203.0.113.77'),
      );
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(20)).toEqual([429, 429]);
  });
});

describe('止められた人', () => {
  it('つながっている端末は切れ、もう一度ログインもできない', async () => {
    await member('leaver', 'viewer');
    expect((await call('leaver', 'GET', '/api/v1/tree')).status).toBe(200);
    const id = ids.get('leaver')!;
    expect(
      (await call('admin', 'PATCH', `/api/v1/admin/users/${id}`, { disabled: true })).status,
    ).toBe(200);
    expect((await call('leaver', 'GET', '/api/v1/tree')).status).toBe(401);
    expect((await signIn(address('leaver'))).status).toBeGreaterThanOrEqual(400);
  });
});

describe('再設定リンク', () => {
  it('同時に作っても、別の人のリンクと混ざらない', async () => {
    const people = ['viewer', 'editor', 'admin'];
    const links = await Promise.all(people.map((who) => createResetLink(address(who))));
    expect(links.every(Boolean)).toBe(true);
    expect(new Set(links).size).toBe(3);
  });
});

describe('書き出し', () => {
  it('privatizeLiving=false なら、伏せずに書き出す', async () => {
    const get = async (value: string) =>
      (await call('viewer', 'GET', `/api/v1/export/gedcom?privatizeLiving=${value}`)).text();
    expect((await get('false')).length).toBeGreaterThan((await get('true')).length);
  });
});
