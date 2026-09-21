import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { exportGedcom } from '../src/services/gedcom.js';

/**
 * 実際のPostgreSQLに対する疎通テスト。
 * CIでは migrations ジョブがマイグレーションとデモデータを用意してから走らせる。
 */
const app = createApp();
const email = `itest-${randomUUID().slice(0, 8)}@example.com`;
const password = 'familytree-itest';
let cookie = '';

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (cookie) headers.set('cookie', cookie);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return app.request(`http://localhost${path}`, { ...init, headers });
}

/**
 * IP単位の制限（Better Authの rateLimit テーブル）を空にする。
 * ここで確かめたいのはアカウント単位の待ち時間なので、
 * 前の実行が残した数え上げに巻き込まれないようにする。
 */
async function clearIpRateLimit(): Promise<void> {
  const { sql } = await import('drizzle-orm');
  await getDb().execute(sql`delete from "rateLimit"`);
}

beforeAll(async () => {
  await clearIpRateLimit();
  await auth.api.signUpEmail({ body: { email, password, name: '疎通テスト', locale: 'ja' } });
  const { eq } = await import('drizzle-orm');
  await getDb().update(schema.user).set({ role: 'owner' }).where(eq(schema.user.email, email));

  const signIn = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  expect(signIn.status).toBe(200);
  cookie = (signIn.headers.getSetCookie?.() ?? [signIn.headers.get('set-cookie') ?? ''])
    .map((value) => value.split(';')[0])
    .filter(Boolean)
    .join('; ');
  expect(cookie).not.toBe('');
});

afterAll(async () => {
  await closeDb();
});

describe('ログインの壁', () => {
  it('ログインしていないと家系図は見えない', async () => {
    const response = await app.request('http://localhost/api/v1/tree');
    expect(response.status).toBe(401);
  });

  it('死活監視は認証なしで応答する', async () => {
    expect((await app.request('http://localhost/healthz')).status).toBe(200);
    expect((await app.request('http://localhost/readyz')).status).toBe(200);
  });

  it('自由登録は塞がれている', async () => {
    const response = await app.request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'stranger@example.com', password: 'password1', name: 'x' }),
    });
    expect(response.status).toBe(403);
  });
});

describe('人物と関係', () => {
  let personId = '';
  let version = 0;

  it('名前だけで登録できる', async () => {
    const response = await request('/api/v1/persons', {
      method: 'POST',
      body: JSON.stringify({ given: '一', family: '試験' }),
    });
    expect(response.status).toBe(201);
    const person = (await response.json()) as { id: string; version: number };
    personId = person.id;
    version = person.version;
    expect(personId).toBeTruthy();
  });

  it('名前が1つもないと弾く', async () => {
    const response = await request('/api/v1/persons', { method: 'POST', body: JSON.stringify({}) });
    expect(response.status).toBe(422);
  });

  it('親を同時に作れる', async () => {
    const response = await request('/api/v1/persons', {
      method: 'POST',
      body: JSON.stringify({
        given: '親',
        family: '試験',
        anchor: { kind: 'parent', personId, relation: 'biological' },
      }),
    });
    expect(response.status).toBe(201);
    const detail = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      parents: { personId: string }[];
    };
    expect(detail.parents.length).toBeGreaterThan(0);
  });

  it('versionが合わないと409になる', async () => {
    const ok = await request(`/api/v1/persons/${personId}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, note: '一度目' }),
    });
    expect(ok.status).toBe(200);
    const stale = await request(`/api/v1/persons/${personId}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, note: '二度目' }),
    });
    expect(stale.status).toBe(409);
  });

  it('検索で見つかる', async () => {
    const response = await request(`/api/v1/search?q=${encodeURIComponent('しけん')}`);
    expect(response.status).toBe(200);
  });
});

describe('家系図のデータ', () => {
  it('ETagが効き、2回目は304になる', async () => {
    const first = await request('/api/v1/tree');
    expect(first.status).toBe(200);
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    const second = await request('/api/v1/tree', { headers: { 'if-none-match': etag! } });
    expect(second.status).toBe(304);
  });

  it('GEDCOMで書き出して読み直せる', async () => {
    const text = await exportGedcom(getDb());
    expect(text).toContain('0 HEAD');
    expect(text).toContain('0 TRLR');
    const preview = await request('/api/v1/import/gedcom?dryRun=true', {
      method: 'POST',
      body: text,
    });
    expect(preview.status).toBe(200);
    const counts = (await preview.json()) as { persons: number; families: number };
    expect(counts.persons).toBeGreaterThan(0);
  });
});

describe('仕様書', () => {
  it('OpenAPIを返す', async () => {
    const response = await app.request('http://localhost/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const document = (await response.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths).length).toBeGreaterThan(30);
  });
});

describe('ログイン試行の制限（要件5章）', () => {
  const victim = `lockout-${randomUUID().slice(0, 8)}@example.com`;

  beforeAll(async () => {
    await auth.api.signUpEmail({
      body: { email: victim, password: 'familytree-itest', name: '制限テスト', locale: 'ja' },
    });
    await clearIpRateLimit();
  });

  it('続けて間違えると待ち時間が入り、ロックはされない', async () => {
    const attempt = (password: string) =>
      app.request('http://localhost/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: victim, password }),
      });

    let throttled = false;
    for (let i = 0; i < 12; i++) {
      const response = await attempt('definitely-wrong');
      if (response.status === 429) {
        throttled = true;
        break;
      }
      expect(response.status).toBe(401);
    }
    expect(throttled, '10回失敗しても待ち時間が入らなかった').toBe(true);

    // 正しいパスワードでも待ち時間の間は入れないが、アカウントは生きている。
    const { loginDelaySeconds } = await import('../src/auth.js');
    expect(await loginDelaySeconds(victim)).toBeGreaterThan(0);
    const { eq } = await import('drizzle-orm');
    const [row] = await getDb()
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, victim))
      .limit(1);
    expect(row?.disabledAt ?? null).toBeNull();
  });
});

describe('年表と地図（要件6章）', () => {
  it('年表は古い順で、未来の出来事を含まない', async () => {
    const response = await request('/api/v1/timeline');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      events: { sort: number; kind: string; date: { year: number } }[];
      range: { from: number | null; to: number | null };
    };
    expect(body.events.length).toBeGreaterThan(10);
    const sorts = body.events.map((event) => event.sort);
    expect(sorts).toEqual([...sorts].sort((a, b) => a - b));
    expect(body.range.to ?? 0).toBeLessThanOrEqual(new Date().getFullYear());
    expect(new Set(body.events.map((event) => event.kind))).toContain('birth');
  });

  it('地図は緯度経度のある場所だけを返す', async () => {
    const response = await request('/api/v1/places/map');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      places: { lat: number; lng: number; markers: { kind: string; personIds: string[] }[] }[];
    };
    expect(body.places.length).toBeGreaterThan(0);
    for (const place of body.places) {
      expect(Number.isFinite(place.lat)).toBe(true);
      expect(Number.isFinite(place.lng)).toBe(true);
      // 誰とも結びついていない場所は出さない。
      expect(place.markers.length).toBeGreaterThan(0);
    }
    const kinds = new Set(
      body.places.flatMap((place) => place.markers.map((marker) => marker.kind)),
    );
    expect(kinds).toContain('grave');
    expect(kinds).toContain('residence');
  });

  it('ログインしていないと見えない', async () => {
    expect((await app.request('http://localhost/api/v1/timeline')).status).toBe(401);
    expect((await app.request('http://localhost/api/v1/places/map')).status).toBe(401);
  });
});
