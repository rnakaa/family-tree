import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { exportGedcom } from '../src/services/gedcom.js';

/** 新しい家族を一から作るときの、つなぎ方と元に戻し方（実際のPostgreSQLで確かめる）。 */
const app = createApp();
const email = `itest-${randomUUID().slice(0, 8)}@example.com`;
const password = 'familytree-itest';
let cookie = '';

interface Detail {
  person: { id: string; version: number; note: string | null; givenName: string | null };
  parents: { unionId: string; personId: string; relation: string }[];
  spouses: { unionId: string; personId: string | null; type: string }[];
  children: { unionId: string; personId: string; relation: string }[];
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  return app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const add = async (given: string, anchor?: Record<string, unknown>): Promise<string> => {
  const response = await call('POST', '/persons', { family: '組立', given, anchor });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
};
const detail = async (id: string) => (await (await call('GET', `/persons/${id}`)).json()) as Detail;
const parentIds = async (id: string) =>
  (await detail(id)).parents.map((parent) => parent.personId).sort();

beforeAll(async () => {
  await getDb().execute(sql`delete from "rateLimit"`);
  await auth.api.signUpEmail({ body: { email, password, name: 'つなぎ方テスト', locale: 'ja' } });
  await getDb().update(schema.user).set({ role: 'editor' }).where(eq(schema.user.email, email));
  const signIn = await app.request('http://localhost/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  cookie = (signIn.headers.getSetCookie?.() ?? []).map((value) => value.split(';')[0]).join('; ');
  expect(cookie).not.toBe('');
});

afterAll(async () => {
  // ここで作った人は、ほかのテストの家系図に混ざらないように消しておく。
  await getDb()
    .delete(schema.unions)
    .where(
      sql`${schema.unions.partnerAId} in (select id from persons where family_name = '組立')
      or ${schema.unions.partnerBId} in (select id from persons where family_name = '組立')
      or ${schema.unions.id} in (select union_id from union_children uc join persons p on p.id = uc.child_id where p.family_name = '組立')`,
    );
  await getDb().delete(schema.persons).where(eq(schema.persons.familyName, '組立'));
  await closeDb();
});

describe('家族を足す順番を変えても、同じ家族になる', () => {
  it('子を先に足してから配偶者を足すと、2人の子にできる', async () => {
    const me = await add('本人');
    const child = await add('長子', { kind: 'child', personId: me });
    const unionId = (await detail(me)).children[0]!.unionId;
    const spouse = await add('相手', { kind: 'spouse', personId: me, unionId });
    expect(await parentIds(child)).toEqual([me, spouse].sort());
    // 組は1つのまま、種類は婚姻になる。
    const after = await detail(me);
    expect(after.spouses).toHaveLength(1);
    expect(after.spouses[0]).toMatchObject({ personId: spouse, type: 'marriage' });
  });

  it('再婚した人の子は、どちらの相手との子かを選べる', async () => {
    const me = await add('本人');
    const first = await add('前の相手', { kind: 'spouse', personId: me });
    const second = await add('今の相手', { kind: 'spouse', personId: me });
    const unionWith = (id: string, spouses: Detail['spouses']) =>
      spouses.find((spouse) => spouse.personId === id)!.unionId;
    const { spouses } = await detail(me);
    const elder = await add('兄', {
      kind: 'child',
      personId: me,
      unionId: unionWith(first, spouses),
    });
    const younger = await add('弟', {
      kind: 'child',
      personId: me,
      unionId: unionWith(second, spouses),
    });
    const alone = await add('相手を書かない子', { kind: 'child', personId: me, unionId: null });
    expect(await parentIds(elder)).toEqual([me, first].sort());
    expect(await parentIds(younger)).toEqual([me, second].sort());
    expect(await parentIds(alone)).toEqual([me]);
  });

  it('夫婦として登録済みの2人を、順に親としてつなぐと、その夫婦の子になる', async () => {
    const father = await add('父');
    const mother = await add('母', { kind: 'spouse', personId: father });
    const elder = await add('兄', { kind: 'child', personId: father });
    const younger = await add('妹');
    for (const parent of [father, mother])
      await call('POST', `/persons/${parent}/relations`, { kind: 'parent', personId: younger });
    const parents = (await detail(younger)).parents;
    expect(parents.map((parent) => parent.personId).sort()).toEqual([father, mother].sort());
    expect(new Set(parents.map((parent) => parent.unionId)).size).toBe(1);
    expect(parents[0]!.unionId).toBe((await detail(elder)).parents[0]!.unionId);
  });

  it('まちがえて足した親を消してから足し直すと、もう1人の親と組になる', async () => {
    const child = await add('子');
    const father = await add('父', { kind: 'parent', personId: child });
    const wrong = await add('まちがい', { kind: 'parent', personId: child });
    await call('DELETE', `/persons/${wrong}`);
    const mother = await add('母', { kind: 'parent', personId: child });
    const parents = (await detail(child)).parents;
    expect(parents.map((parent) => parent.personId).sort()).toEqual([father, mother].sort());
  });

  it('もうつながっている子や親を、もう一度つなぐと、もうつながっていると答える', async () => {
    const me = await add('本人');
    await add('相手', { kind: 'spouse', personId: me });
    const child = await add('子', { kind: 'child', personId: me });
    const sibling = await add('妹', { kind: 'sibling', personId: child });
    const again = async (id: string, anchor: Record<string, unknown>) => {
      const response = await call('POST', `/persons/${id}/relations`, anchor);
      expect(response.status).toBe(400);
      return JSON.stringify(await response.json());
    };
    expect(await again(child, { kind: 'child', personId: me })).toContain('もう親子として');
    // 「相手は書かない」を選んでも、別の組の子として二重には残らない。
    await again(child, { kind: 'child', personId: me, unionId: null });
    await again(me, { kind: 'parent', personId: child });
    expect(await again(sibling, { kind: 'sibling', personId: child })).toContain('もうきょうだい');
    expect((await detail(me)).children.map((row) => row.personId)).toEqual([child, sibling]);
  });

  it('相手が消された組でも、残った親と子はつながったまま。次の子も同じ組に入る', async () => {
    const me = await add('本人');
    const gone = await add('消す相手', { kind: 'spouse', personId: me });
    const child = await add('子', { kind: 'child', personId: me });
    await add('今の相手', { kind: 'spouse', personId: me });
    await call('DELETE', `/persons/${gone}`);
    expect(await parentIds(child)).toEqual([me]);
    const { spouses, children } = await detail(me);
    expect(children.map((row) => row.personId)).toEqual([child]);
    expect(spouses.map((row) => row.personId)).toContain(null);
    expect(spouses.map((row) => row.personId)).not.toContain(gone);
    const next = await add('次の子', { kind: 'child', personId: me, unionId: null });
    expect((await detail(next)).parents).toMatchObject([
      { personId: me, unionId: children[0]!.unionId },
    ]);
    // 書き出したファイルにも、いない人を指す行は残らない。
    expect(await exportGedcom(getDb())).not.toContain('@undefined@');
  });

  it('同じ2人を、もう一度夫婦としてつなぐことはできない', async () => {
    const me = await add('本人');
    const spouse = await add('相手', { kind: 'spouse', personId: me });
    const again = await call('POST', `/persons/${spouse}/relations`, {
      kind: 'spouse',
      personId: me,
    });
    expect(again.status).toBe(400);
  });

  it('自分の子孫を、もう1人の親にはできない', async () => {
    const me = await add('本人');
    await add('親', { kind: 'parent', personId: me });
    const child = await add('子', { kind: 'child', personId: me });
    const loop = await call('POST', `/persons/${child}/relations`, {
      kind: 'parent',
      personId: me,
    });
    expect(loop.status).toBe(400);
  });

  it('つなげなかったときは、人だけが残ることもない', async () => {
    const given = `残らない${randomUUID().slice(0, 6)}`;
    const response = await call('POST', '/persons', {
      family: '組立',
      given,
      anchor: { kind: 'child', personId: randomUUID() },
    });
    expect(response.status).toBe(404);
    const rows = await getDb()
      .select()
      .from(schema.persons)
      .where(eq(schema.persons.givenName, given));
    expect(rows).toHaveLength(0);
  });
});

describe('元に戻す', () => {
  it('外した親子のつながりを、種類ごと戻せる', async () => {
    const me = await add('本人');
    const child = await add('養子', { kind: 'child', personId: me, relation: 'adopted' });
    const { unionId } = (await detail(me)).children[0]!;
    const removed = (await (
      await call('DELETE', `/unions/${unionId}/children/${child}`)
    ).json()) as {
      auditId: string;
    };
    expect(await parentIds(child)).toEqual([]);
    expect((await call('POST', `/audit/${removed.auditId}/revert`)).status).toBe(200);
    expect((await detail(child)).parents).toMatchObject([{ personId: me, relation: 'adopted' }]);
  });

  it('外した夫婦のつながりを戻せて、履歴にも並ぶ', async () => {
    const me = await add('本人');
    const spouse = await add('相手', { kind: 'spouse', personId: me });
    const { unionId } = (await detail(me)).spouses[0]!;
    const removed = (await (await call('DELETE', `/unions/${unionId}`)).json()) as {
      auditId: string;
    };
    expect((await detail(me)).spouses).toHaveLength(0);
    expect((await call('POST', `/audit/${removed.auditId}/revert`)).status).toBe(200);
    expect((await detail(me)).spouses[0]!.personId).toBe(spouse);
    const audit = (await (
      await call('GET', `/audit?entityType=person&entityId=${spouse}`)
    ).json()) as { entityType: string; action: string }[];
    expect(audit.some((e) => e.entityType === 'union' && e.action === 'delete')).toBe(true);
  });

  it('前の変更を戻しても、あとから直した別の項目は消えない', async () => {
    const me = await add('本人');
    const edit = async (patch: Record<string, unknown>) =>
      call('PATCH', `/persons/${me}`, { version: (await detail(me)).person.version, ...patch });
    await edit({ note: '先に書いたメモ' });
    await edit({ given: '改名' });
    const audit = (await (await call('GET', `/audit?entityType=person&entityId=${me}`)).json()) as {
      id: string;
      action: string;
      after: { note?: string; givenName?: string };
    }[];
    const first = audit.find((e) => e.action === 'update' && e.after.givenName === '本人')!;
    expect((await call('POST', `/audit/${first.id}/revert`)).status).toBe(200);
    expect((await detail(me)).person).toMatchObject({ note: null, givenName: '改名' });
  });

  it('消した人は一覧に出て、つながりごと戻せる', async () => {
    const me = await add('本人');
    const child = await add('子', { kind: 'child', personId: me });
    await call('DELETE', `/persons/${child}`);
    const deleted = (await (await call('GET', '/persons/deleted')).json()) as { id: string }[];
    expect(deleted.some((person) => person.id === child)).toBe(true);
    await call('POST', `/persons/${child}/restore`);
    expect(await parentIds(child)).toEqual([me]);
  });
});

describe('家系図のデータ', () => {
  it('離婚の印に添える年を、結婚と離婚の日付から渡す', async () => {
    const me = await add('本人');
    await add('前の相手', { kind: 'spouse', personId: me });
    const { unionId } = (await detail(me)).spouses[0]!;
    const patched = await call('PATCH', `/unions/${unionId}`, {
      version: 1,
      startDate: { year: 1980 },
      endDate: { year: 1990, month: 3 },
      endReason: 'divorce',
    });
    expect(patched.status).toBe(200);
    const tree = (await (await call('GET', '/tree')).json()) as { unions: { id: string }[] };
    expect(tree.unions.find((union) => union.id === unionId)).toMatchObject({
      endReason: 'divorce',
      startYear: 1980,
      endYear: 1990,
    });
  });
});
