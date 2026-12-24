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

  it('エラーの文は画面の言語（x-locale）で返る', async () => {
    const message = async (locale?: string) => {
      const response = await app.request('http://localhost/api/v1/tree', {
        headers: locale ? { 'x-locale': locale } : {},
      });
      expect(response.status).toBe(401);
      return ((await response.json()) as { error: { message: string } }).error.message;
    };
    expect(await message()).toBe('ログインが必要です');
    expect(await message('en')).toBe('Please sign in to continue.');
    expect(await message('ru')).toBe('Войдите, чтобы продолжить.');
    // 知らない言語なら既定の日本語。
    expect(await message('fr')).toBe('ログインが必要です');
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

  it('親子の種類を後から直せる', async () => {
    const detail = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      parents: { unionId: string; relation: string }[];
    };
    const unionId = detail.parents[0]!.unionId;
    const response = await request(`/api/v1/unions/${unionId}/children/${personId}`, {
      method: 'PATCH',
      body: JSON.stringify({ relation: 'adopted' }),
    });
    expect(response.status).toBe(200);
    const after = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      parents: { relation: string }[];
    };
    expect(after.parents[0]!.relation).toBe('adopted');
  });

  it('婚姻の日と終わり方を後から直せる', async () => {
    const spouse = await request('/api/v1/persons', {
      method: 'POST',
      body: JSON.stringify({ given: '配偶', family: '試験', anchor: { kind: 'spouse', personId } }),
    });
    expect(spouse.status).toBe(201);
    const detail = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      spouses: { unionId: string; version: number }[];
    };
    const union = detail.spouses[0]!;
    const response = await request(`/api/v1/unions/${union.unionId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        version: union.version,
        type: 'marriage',
        startDate: { year: 1970, month: 4, qualifier: 'exact', calendar: 'gregorian' },
        endDate: { year: 1990, qualifier: 'about', calendar: 'gregorian' },
        endReason: 'divorce',
      }),
    });
    expect(response.status).toBe(200);
    const after = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      spouses: { startDate: { year: number } | null; endReason: string | null; version: number }[];
    };
    expect(after.spouses[0]!.startDate?.year).toBe(1970);
    expect(after.spouses[0]!.endReason).toBe('divorce');
    expect(after.spouses[0]!.version).toBe(union.version + 1);
  });

  it('他言語の表記と出生順を保存できる', async () => {
    const current = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      person: { version: number };
    };
    const response = await request(`/api/v1/persons/${personId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        version: current.person.version,
        variants: [{ script: 'ru', family: 'Сикэн', given: 'Хадзимэ' }],
        birthOrder: 2,
      }),
    });
    expect(response.status).toBe(200);
    const after = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      person: { nameVariants: { script: string }[]; birthOrder: number | null };
    };
    expect(after.person.nameVariants[0]?.script).toBe('ru');
    expect(after.person.birthOrder).toBe(2);
  });

  it('写真の説明と撮影年を直し、一覧から外せる', async () => {
    const photoId = randomUUID();
    await getDb()
      .insert(schema.photos)
      .values({ id: photoId, storageKey: `itest/${photoId}.jpg`, width: 10, height: 10 });
    await getDb().insert(schema.personPhotos).values({ id: randomUUID(), personId, photoId });

    const patched = await request(`/api/v1/photos/${photoId}`, {
      method: 'PATCH',
      body: JSON.stringify({ caption: '七五三', takenYear: 1985 }),
    });
    expect(patched.status).toBe(200);
    const detail = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      photos: { id: string; caption: string | null; takenYear: number | null }[];
    };
    const photo = detail.photos.find((candidate) => candidate.id === photoId);
    expect(photo?.caption).toBe('七五三');
    expect(photo?.takenYear).toBe(1985);

    const removed = await request(`/api/v1/persons/${personId}/photos/${photoId}`, {
      method: 'DELETE',
    });
    expect(removed.status).toBe(200);
    const after = (await (await request(`/api/v1/persons/${personId}`)).json()) as {
      photos: { id: string }[];
    };
    expect(after.photos.some((candidate) => candidate.id === photoId)).toBe(false);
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
    // 口の一覧も、ログインした人だけに見せる。
    expect((await app.request('http://localhost/api/v1/openapi.json')).status).toBe(401);
    const response = await request('/api/v1/openapi.json');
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
    // 登録する場所は出身地と墓地だけ。住まいや亡くなった場所は地図に出さない。
    expect(kinds).toContain('grave');
    expect(kinds).toContain('birth');
    expect([...kinds].every((kind) => kind === 'birth' || kind === 'grave')).toBe(true);
  });

  it('ログインしていないと見えない', async () => {
    expect((await app.request('http://localhost/api/v1/timeline')).status).toBe(401);
    expect((await app.request('http://localhost/api/v1/places/map')).status).toBe(401);
  });
});

describe('案内ツアーの進み具合（#18）', () => {
  it('手順を覚え、終わり・やめた・やり直しを記録できる', async () => {
    const tour = `test-${randomUUID().slice(0, 6)}`;
    const put = async (body: Record<string, unknown>) =>
      request(`/api/v1/me/onboarding/${tour}`, { method: 'PUT', body: JSON.stringify(body) });
    const read = async () =>
      (
        (await (await request('/api/v1/me/onboarding')).json()) as {
          tours: Record<
            string,
            { step: string | null; completedAt: string | null; dismissedAt: string | null }
          >;
        }
      ).tours[tour];

    expect(await read()).toBeUndefined();
    expect((await put({ version: 1, step: 'panel' })).status).toBe(200);
    expect(await read()).toMatchObject({ step: 'panel', completedAt: null, dismissedAt: null });

    await put({ version: 1, status: 'completed' });
    expect((await read())?.completedAt).toBeTruthy();
    // 「進めている」の知らせが後から届いても、終わった印は消えない。
    await put({ version: 1, step: 'done' });
    expect((await read())?.completedAt).toBeTruthy();
    // 版が上がったら、前の版の「終わった」は持ち越さない。
    await put({ version: 2, step: 'welcome' });
    expect(await read()).toMatchObject({ step: 'welcome', completedAt: null });
    await put({ version: 2, status: 'completed' });

    await put({ version: 1, status: 'reset' });
    expect(await read()).toMatchObject({ step: null, completedAt: null, dismissedAt: null });

    await put({ version: 1, status: 'dismissed' });
    expect((await read())?.dismissedAt).toBeTruthy();
  });

  it('ツアーの名前の形がおかしければ断る', async () => {
    const response = await request('/api/v1/me/onboarding/Bad_Name!', {
      method: 'PUT',
      body: JSON.stringify({ version: 1 }),
    });
    expect(response.status).toBe(422);
  });

  it('ログインしていなければ読めない', async () => {
    expect((await app.request('http://localhost/api/v1/me/onboarding')).status).toBe(401);
  });
});

describe('地名の言語（#16）', () => {
  it('言語ごとの名前を登録すると、画面の言語で返り、どの言語の名前でも探せる', async () => {
    const tag = randomUUID().slice(0, 6);
    const names = { ja: `桜ヶ丘 ${tag}`, en: `Sakuragaoka ${tag}`, ru: `Сакурагаока ${tag}` };
    const created = await request('/api/v1/places', {
      method: 'POST',
      headers: { 'x-locale': 'en' },
      body: JSON.stringify({ name: names.ja, names, lat: 35.6, lng: 139.4 }),
    });
    expect(created.status).toBe(201);
    expect(((await created.json()) as { name: string }).name).toBe(names.en);

    const search = async (q: string, locale: string) =>
      (await (
        await request(`/api/v1/places?q=${encodeURIComponent(q)}`, {
          headers: { 'x-locale': locale },
        })
      ).json()) as { name: string }[];
    expect((await search(names.en, 'ru')).map((place) => place.name)).toContain(names.ru);
    expect((await search(names.ja, 'ja')).map((place) => place.name)).toContain(names.ja);
    // キーの名前（en など）では当たらない。
    expect(await search('"en"', 'ja')).toHaveLength(0);
  });

  it('言語ごとの名前がない場所は、登録したときの名前のまま', async () => {
    const name = `名もなき丘 ${randomUUID().slice(0, 6)}`;
    const created = await request('/api/v1/places', {
      method: 'POST',
      headers: { 'x-locale': 'ru' },
      body: JSON.stringify({ name }),
    });
    expect(((await created.json()) as { name: string }).name).toBe(name);
  });
});

describe('消した人の扱い', () => {
  it('削除した人の出来事は年表にも地図にも残らない', async () => {
    const created = await request('/api/v1/persons', {
      method: 'POST',
      body: JSON.stringify({ given: '消える人', family: '疎通' }),
    });
    const person = (await created.json()) as { id: string };

    const place = await request('/api/v1/places', {
      method: 'POST',
      body: JSON.stringify({
        name: `疎通テストの地 ${randomUUID().slice(0, 6)}`,
        lat: 35.0,
        lng: 135.0,
      }),
    });
    const placeId = ((await place.json()) as { id: string }).id;

    await request(`/api/v1/persons/${person.id}/facts`, {
      method: 'POST',
      body: JSON.stringify({
        kind: 'residence',
        title: '消えるはずの住まい',
        from: { year: 1999, qualifier: 'exact', calendar: 'gregorian' },
      }),
    });
    await request(`/api/v1/persons/${person.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version: 1, birthPlaceId: placeId }),
    });

    const before = (await (await request('/api/v1/timeline')).json()) as {
      events: { id: string }[];
    };
    expect(before.events.some((event) => event.id.startsWith('fact:'))).toBe(true);
    const beforeMap = (await (await request('/api/v1/places/map')).json()) as {
      places: { id: string }[];
    };
    expect(beforeMap.places.some((candidate) => candidate.id === placeId)).toBe(true);

    await request(`/api/v1/persons/${person.id}`, { method: 'DELETE' });

    const after = (await (await request('/api/v1/timeline')).json()) as {
      events: { personIds: string[] }[];
    };
    expect(after.events.some((event) => event.personIds.includes(person.id))).toBe(false);
    const afterMap = (await (await request('/api/v1/places/map')).json()) as {
      places: { id: string }[];
    };
    expect(afterMap.places.some((candidate) => candidate.id === placeId)).toBe(false);
  });

  it('同じ名前の場所は作り直さない', async () => {
    const name = `重複チェック ${randomUUID().slice(0, 6)}`;
    const first = await request('/api/v1/places', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    expect(first.status).toBe(201);
    const firstId = ((await first.json()) as { id: string }).id;

    // 2回目は作らずに、同じ場所を返す。座標が分かったときだけ埋める。
    const second = await request('/api/v1/places', {
      method: 'POST',
      body: JSON.stringify({ name, lat: 35.5, lng: 139.5 }),
    });
    expect(second.status).toBe(200);
    const filled = (await second.json()) as { id: string; lat: number | null };
    expect(filled.id).toBe(firstId);
    expect(filled.lat).toBe(35.5);
  });
});
