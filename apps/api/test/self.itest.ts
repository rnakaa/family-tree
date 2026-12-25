import { randomUUID } from 'node:crypto';
import type { Role } from '@family-tree/shared';
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';

/** 家系図の中の自分を、本人が選ぶ・外す・足す。 */
const app = createApp();
const run = randomUUID().slice(0, 8);
const password = 'familytree-itest';
/** ここで作る人の姓。最後にまとめて消す。 */
const family = `自分${run}`;
const address = (who: string) => `self-${who}-${run}@example.com`;
const cookies = new Map<string, string>();
const ids = new Map<string, string>();

async function call(
  who: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: {
      'x-locale': 'ja',
      ...(who ? { cookie: cookies.get(who)! } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  // biome-ignore lint/suspicious/noExplicitAny: テストで中身を見るだけ
  const data = (text ? JSON.parse(text) : null) as any;
  return { status: response.status, data, etag: response.headers.get('etag') };
}

async function member(who: string, role: Role, locale: 'ja' | 'ru' = 'ja'): Promise<void> {
  const created = await auth.api.signUpEmail({
    body: { email: address(who), password, name: who, locale },
  });
  await getDb().update(schema.user).set({ role }).where(eq(schema.user.id, created.user.id));
  ids.set(who, created.user.id);
  const response = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: address(who), password }),
  });
  cookies.set(
    who,
    response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; '),
  );
}

async function person(given: string, extra: Record<string, unknown> = {}): Promise<string> {
  const response = await call('owner', 'POST', '/persons', { family, given, ...extra });
  expect(response.status).toBe(201);
  return response.data.id;
}
const choose = (who: string, personId: string, extra: Record<string, unknown> = {}) =>
  call(who, 'PUT', '/me/person', { personId, ...extra });
const linked = async (who: string) => (await call(who, 'GET', '/me')).data.personId;
const row = async (who: string) =>
  (
    await getDb()
      .select()
      .from(schema.user)
      .where(eq(schema.user.id, ids.get(who)!))
  )[0]!;
const people = () =>
  getDb().select().from(schema.persons).where(eq(schema.persons.familyName, family));
const claims = (who: string) =>
  getDb()
    .select()
    .from(schema.plazaNotices)
    .where(
      and(eq(schema.plazaNotices.userId, ids.get(who)!), eq(schema.plazaNotices.kind, 'claimed')),
    )
    .orderBy(desc(schema.plazaNotices.createdAt));

beforeAll(async () => {
  await getDb().execute(sql`delete from "rateLimit"`);
  await member('owner', 'owner');
  await member('owner-ru', 'owner', 'ru');
  await member('admin', 'admin');
  await member('mika', 'editor');
  await member('ivan', 'editor');
  await member('viewer', 'viewer');
});

beforeEach(async () => {
  await getDb().execute(sql`delete from "rateLimit"`);
  await getDb()
    .update(schema.user)
    .set({ personId: null })
    .where(inArray(schema.user.id, [...ids.values()]));
});

afterAll(async () => {
  await getDb()
    .delete(schema.user)
    .where(like(schema.user.email, `self-%-${run}@example.com`));
  const mine = sql`(select id from persons where family_name = ${family})`;
  await getDb().execute(sql`delete from unions where partner_a_id in ${mine} or partner_b_id in ${mine}
    or id in (select union_id from union_children where child_id in ${mine})`);
  await getDb().delete(schema.persons).where(eq(schema.persons.familyName, family));
  await getDb().execute(sql`delete from "rateLimit"`);
  await closeDb();
});

describe('自分を選ぶ', () => {
  it('選ぶ・選び直す・外すができ、図と記録に残る', async () => {
    const [first, second] = [await person('一'), await person('二')];
    const before = await call('mika', 'GET', '/tree');
    expect(before.data.selfPersonId).toBeNull();

    const chosen = await choose('mika', first);
    expect(chosen.status).toBe(200);
    expect(chosen.data).toMatchObject({ id: ids.get('mika'), personId: first, role: 'editor' });
    expect(await linked('mika')).toBe(first);
    // 図の中身が同じでも、「自分」が変わったら、前の図を使い回さない。
    const after = await call('mika', 'GET', '/tree', undefined, { 'if-none-match': before.etag! });
    expect(after.status).toBe(200);
    expect(after.data.selfPersonId).toBe(first);

    expect((await choose('mika', second)).status).toBe(200);
    expect(await linked('mika')).toBe(second);
    // 手放した人物は、ほかの人が選べる。
    expect((await choose('ivan', first)).status).toBe(200);

    expect((await call('mika', 'DELETE', '/me/person')).data.personId).toBeNull();
    expect(await linked('mika')).toBeNull();
    // 外しても、人物は消えない。
    expect((await call('mika', 'GET', `/persons/${second}`)).status).toBe(200);

    const log = await getDb()
      .select()
      .from(schema.auditLog)
      .where(
        and(eq(schema.auditLog.entityType, 'user'), eq(schema.auditLog.entityId, ids.get('mika')!)),
      )
      .orderBy(schema.auditLog.createdAt);
    expect(log.map(({ before, after }) => ({ before, after }))).toEqual([
      { before: { personId: null }, after: { personId: first, via: 'self' } },
      { before: { personId: first }, after: { personId: second, via: 'self' } },
      { before: { personId: second }, after: { personId: null, via: 'self' } },
    ]);
    expect(log.every((entry) => entry.userId === ids.get('mika'))).toBe(true);
  });

  it('閲覧だけの人も選べて、選んだ自分のページだけ書ける', async () => {
    const [mine, other] = [await person('見る人'), await person('別の人')];
    expect((await choose('viewer', mine)).status).toBe(200);
    expect((await row('viewer')).role).toBe('viewer');
    const edit = (id: string) =>
      call('viewer', 'PATCH', `/persons/${id}`, { note: 'x', version: 1 });
    expect((await edit(mine)).status).toBe(200);
    expect((await edit(other)).status).toBe(404);
  });

  it('亡くなった人・削除された人・いない人は選べない', async () => {
    const past = await person('故人', { isLiving: false });
    const dated = await person('命日', { deathDate: { year: 2001, qualifier: 'exact' } });
    const removed = await person('削除');
    expect((await call('owner', 'DELETE', `/persons/${removed}`)).status).toBe(200);
    for (const id of [past, dated]) {
      const refused = await choose('mika', id);
      expect(refused.status).toBe(400);
      expect(refused.data.error.message).toContain('亡くなった方');
    }
    for (const id of [removed, randomUUID()]) expect((await choose('mika', id)).status).toBe(404);
    expect((await call('mika', 'PUT', '/me/person', { personId: 'x' })).status).toBe(422);
    expect(await linked('mika')).toBeNull();
  });

  it('ほかの人がもう選んでいる人物は選べず、分かる言葉で伝える', async () => {
    const id = await person('取り合い');
    expect((await choose('ivan', id)).status).toBe(200);
    const refused = await choose('mika', id);
    expect(refused.status).toBe(409);
    expect(refused.data.error).toMatchObject({ code: 'person_taken' });
    expect(refused.data.error.message).toContain('ほかのアカウント');
    const russian = await call('mika', 'PUT', '/me/person', { personId: id }, { 'x-locale': 'ru' });
    expect(russian.data.error.message).toContain('уже связан');
    expect((await call('mika', 'GET', '/me/person/taken')).data.personIds).toContain(id);
    // 自分の分は「取られている」に入れない。
    expect((await call('ivan', 'GET', '/me/person/taken')).data.personIds).not.toContain(id);
    // もう選んである自分を、もう一度選んでも困らない。
    expect((await choose('ivan', id)).status).toBe(200);
  });

  it('同時に同じ人物を選んでも、通るのは1人だけ', async () => {
    for (let round = 0; round < 5; round++) {
      const id = await person(`同時${round}`);
      const everyone = ['mika', 'ivan', 'viewer', 'admin'];
      const results = await Promise.all([
        ...everyone.map((who) => choose(who, id)),
        // オーナーが、メンバーの画面で同じ人物につなごうとしても同じ。
        call('owner', 'PATCH', `/admin/users/${ids.get('owner')}`, { personId: id }),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 409, 409, 409, 409]);
      const holders = await getDb()
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.personId, id));
      expect(holders).toHaveLength(1);
    }
  });

  it('変えられるのは自分のつながりだけ。役割も、ほかの人の分も変わらない', async () => {
    const [mine, theirs] = [await person('自分の分'), await person('人の分')];
    expect((await choose('ivan', theirs)).status).toBe(200);
    const sneaky = await choose('mika', mine, {
      role: 'owner',
      id: ids.get('ivan'),
      userId: ids.get('ivan'),
    });
    expect(sneaky.status).toBe(200);
    expect(await row('mika')).toMatchObject({ role: 'editor', personId: mine });
    expect(await row('ivan')).toMatchObject({ role: 'editor', personId: theirs });
    expect((await call(null, 'PUT', '/me/person', { personId: mine })).status).toBe(401);
  });

  it('続けて何度も変えると、しばらく待ってもらう（ほかの家族は止まらない）', async () => {
    const id = await person('連打');
    const statuses: number[] = [];
    for (let index = 0; index < 32; index++) statuses.push((await choose('mika', id)).status);
    expect(statuses.filter((status) => status === 429)).toHaveLength(2);
    expect((await call('ivan', 'DELETE', '/me/person')).status).toBe(200);
  });
});

describe('自分を足す', () => {
  const create = (who: string, body: Record<string, unknown>) =>
    call(who, 'POST', '/me/person', { family, replaces: null, ...body });

  it('足して、家族とつなぎ、同時に自分にする', async () => {
    const parent = await person('母');
    const made = await create('mika', {
      given: '美香',
      anchor: { kind: 'child', personId: parent },
    });
    expect(made.status).toBe(201);
    const id = made.data.personId as string;
    expect(await linked('mika')).toBe(id);
    const detail = await call('mika', 'GET', `/persons/${id}`);
    expect(detail.data.person).toMatchObject({
      familyName: family,
      givenName: '美香',
      isLiving: true,
    });
    expect(detail.data.parents.map((item: { personId: string }) => item.personId)).toEqual([
      parent,
    ]);
    // つながりは、あとでもよい。
    expect((await create('ivan', { given: 'Иван' })).status).toBe(201);
  });

  it('途中で失敗したら、足した人も、つながりも残らない', async () => {
    const before = (await people()).length;
    const partner = await person('相手');
    for (const anchor of [
      { kind: 'child', personId: randomUUID() },
      { kind: 'spouse', personId: partner, unionId: randomUUID() },
    ])
      expect((await create('mika', { given: '途中', anchor })).status).toBe(404);

    // 人を足して家族とつないだあと、アカウントとつなぐところで失敗したとき。
    await getDb().execute(sql`create function itest_refuse() returns trigger language plpgsql
      as 'begin raise exception ''itest''; end'`);
    await getDb().execute(sql`create trigger itest_refuse before update of "personId" on "user"
      for each row execute function itest_refuse()`);
    try {
      const failed = await create('mika', {
        given: '途中',
        anchor: { kind: 'child', personId: partner },
      });
      expect(failed.status).toBe(500);
    } finally {
      await getDb().execute(sql`drop trigger itest_refuse on "user"`);
      await getDb().execute(sql`drop function itest_refuse()`);
    }
    expect(await people()).toHaveLength(before + 1);
    expect((await call('owner', 'GET', `/persons/${partner}`)).data.children).toEqual([]);
    expect(await linked('mika')).toBeNull();
  });

  it('2回押しても、1人しか足さない', async () => {
    const results = await Promise.all([1, 2, 3].map(() => create('mika', { given: '二重' })));
    expect(results.map((result) => result.status).sort()).toEqual([201, 409, 409]);
    expect((await people()).filter((item) => item.givenName === '二重')).toHaveLength(1);
  });

  it('閲覧だけの人は足せない。名前がなければ断る', async () => {
    expect((await create('viewer', { given: '見る人' })).status).toBe(403);
    expect((await create('mika', { family: ' ', given: '' })).status).toBe(422);
    // 亡くなった人としては足せない（送っても効かない）。
    const made = await create('mika', { given: '生きている', isLiving: false });
    expect(made.status).toBe(201);
    const [saved] = await getDb()
      .select()
      .from(schema.persons)
      .where(eq(schema.persons.id, made.data.personId));
    expect(saved?.isLiving).toBe(true);
  });
});

describe('オーナーへのお知らせ', () => {
  it('だれが、どの人物を選んだかが、受け取る人の言語の名前で届く', async () => {
    const id = await person('花子', {
      variants: [{ script: 'ru', family: 'Ямада', given: 'Ханако' }],
    });
    await choose('mika', id);
    const member = { id: ids.get('mika'), name: 'mika' };
    expect((await claims('owner'))[0]?.payload).toEqual({
      member,
      person: { id, name: `${family} 花子` },
    });
    expect((await claims('owner-ru'))[0]?.payload).toEqual({
      member,
      person: { id, name: 'Ханако Ямада' },
    });
    expect(await claims('admin')).toEqual([]);

    // 同じ人を選び直したとき・外したときは、知らせない。
    const count = (await claims('owner')).length;
    await choose('mika', id);
    await call('mika', 'DELETE', '/me/person');
    expect(await claims('owner')).toHaveLength(count);
    // 自分のことは、自分には知らせない。
    await choose('owner', id);
    expect(await claims('owner')).toHaveLength(count);
  });
});

describe('オーナーと管理者がつなぐとき', () => {
  const patch = (who: string, personId: string | null) =>
    call('admin', 'PATCH', `/admin/users/${ids.get(who)}`, { personId });

  it('これまでどおり直せて、同じ決まりを守る', async () => {
    const [id, past] = [await person('管理'), await person('昔の人', { isLiving: false })];
    expect((await patch('mika', id)).status).toBe(200);
    expect(await linked('mika')).toBe(id);
    expect((await patch('ivan', id)).status).toBe(409);
    expect((await patch('ivan', past)).status).toBe(400);
    expect((await patch('ivan', randomUUID())).status).toBe(404);
    // 権限だけを変えるときは、つながりに触れない。
    const role = await call('admin', 'PATCH', `/admin/users/${ids.get('mika')}`, {
      role: 'editor',
    });
    expect(role.status).toBe(200);
    expect(await linked('mika')).toBe(id);
    expect((await patch('mika', null)).status).toBe(200);
    expect(await linked('mika')).toBeNull();
    expect((await call('admin', 'PATCH', '/admin/users/nobody', { personId: id })).status).toBe(
      404,
    );
  });

  it('招待でつなぐときも同じ。招待のあとで取られていたら、つながずに登録だけすませる', async () => {
    const invite = (personId: string) =>
      call('owner', 'POST', '/invitations', { personId, sendEmail: false });
    const accept = async (url: string, who: string) => {
      const response = await call(null, 'POST', '/invitations/accept', {
        token: url.split('/').at(-1),
        name: who,
        password,
        email: address(who),
      });
      expect(response.status).toBe(201);
      const [made] = await getDb()
        .select()
        .from(schema.user)
        .where(eq(schema.user.email, address(who)));
      return made!;
    };
    const [free, lost] = [await person('招待'), await person('先を越された')];
    const [kept, late] = [await invite(free), await invite(lost)];
    expect((await choose('ivan', lost)).status).toBe(200);
    expect((await invite(lost)).status).toBe(409);
    expect((await accept(kept.data.url, 'guest1')).personId).toBe(free);
    expect(await accept(late.data.url, 'guest2')).toMatchObject({ personId: null, role: 'editor' });
  });
});
