import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';

/** 図の上の編集モード：つなぎ替える・つなぐ・まとめて元に戻す（実際のPostgreSQLで確かめる）。 */
const app = createApp();
const family = `編集${randomUUID().slice(0, 6)}`;
const cookies: Record<'editor' | 'viewer', string> = { editor: '', viewer: '' };

interface Union {
  id: string;
  partnerAId: string | null;
  partnerBId: string | null;
  type: string;
  version: number;
  children: { personId: string; relation: string }[];
}
interface Saved {
  ok: true;
  unionId: string;
  auditIds: string[];
}

async function call(
  method: string,
  path: string,
  body?: unknown,
  as: 'editor' | 'viewer' = 'editor',
) {
  return app.request(`http://localhost/api/v1${path}`, {
    method,
    headers: { cookie: cookies[as], 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function ok<T>(response: Response): Promise<T> {
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBeLessThan(300);
  return body as T;
}
const add = async (given: string, anchor?: Record<string, unknown>) =>
  (await ok<{ id: string }>(await call('POST', '/persons', { family, given, anchor }))).id;
const unions = async () => (await ok<{ unions: Union[] }>(await call('GET', '/tree'))).unions;
const coupleOf = async (a: string, b: string | null) =>
  (await unions()).find(
    (u) =>
      (u.partnerAId === a && (u.partnerBId ?? null) === b) ||
      (u.partnerBId === a && (u.partnerAId ?? null) === b),
  )!;
/** その人の親の組（組ごとの親の並び）。 */
const parentsOf = async (child: string) =>
  (await unions())
    .filter((u) => u.children.some((c) => c.personId === child))
    .map((u) => [u.partnerAId, u.partnerBId].filter(Boolean).sort());
const move = (child: string, body: unknown, as: 'editor' | 'viewer' = 'editor') =>
  call('POST', `/persons/${child}/parents`, body, as);
const undo = (ids: string[]) => call('POST', '/audit/revert', { ids });
const audits = async (child: string) =>
  ok<{ id: string; entityType: string; action: string }[]>(
    await call('GET', `/audit?entityType=person&entityId=${child}`),
  );

/** 夫・前の妻・今の妻と、それぞれの子。 */
async function twoMarriages() {
  const me = await add('夫');
  const first = await add('前の妻', { kind: 'spouse', personId: me });
  const second = await add('今の妻', { kind: 'spouse', personId: me });
  const a = await coupleOf(me, first);
  const b = await coupleOf(me, second);
  const child = await add('子', {
    kind: 'child',
    personId: me,
    unionId: a.id,
    relation: 'adopted',
  });
  return { me, first, second, a, b, child };
}

beforeAll(async () => {
  await getDb().execute(sql`delete from "rateLimit"`);
  for (const role of ['editor', 'viewer'] as const) {
    const email = `itest-${randomUUID().slice(0, 8)}@example.com`;
    const password = 'familytree-itest';
    await auth.api.signUpEmail({ body: { email, password, name: '編集テスト', locale: 'ja' } });
    await getDb().update(schema.user).set({ role }).where(eq(schema.user.email, email));
    const signIn = await app.request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    cookies[role] = (signIn.headers.getSetCookie?.() ?? [])
      .map((value) => value.split(';')[0])
      .join('; ');
    expect(cookies[role]).not.toBe('');
  }
});

afterAll(async () => {
  const mine = sql`(select id from persons where family_name = ${family})`;
  await getDb()
    .delete(schema.unions)
    .where(sql`${schema.unions.partnerAId} in ${mine} or ${schema.unions.partnerBId} in ${mine}`);
  await getDb().delete(schema.persons).where(eq(schema.persons.familyName, family));
  await closeDb();
});

describe('子を別の夫婦へ移す', () => {
  it('関係の種類を保ったまま移り、履歴は1つだけ増え、1回で戻せる', async () => {
    const { me, first, second, a, b, child } = await twoMarriages();
    const before = (await audits(child)).length;
    const saved = await ok<Saved>(
      await move(child, { from: a.id, to: { unionId: b.id, version: b.version } }),
    );
    expect(saved.unionId).toBe(b.id);
    expect(await parentsOf(child)).toEqual([[me, second].sort()]);
    expect((await coupleOf(me, second)).children).toMatchObject([
      { personId: child, relation: 'adopted' },
    ]);
    expect((await audits(child)).length).toBe(before + 1);
    expect(saved.auditIds).toHaveLength(1);

    await ok(await undo(saved.auditIds));
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
    expect((await coupleOf(me, first)).children[0]).toMatchObject({ relation: 'adopted' });
    // 同じ操作を2回戻すことはできない。
    expect((await undo(saved.auditIds)).status).toBe(400);
  });

  it('人物ページの履歴からも戻せる', async () => {
    const { me, first, a, b, child } = await twoMarriages();
    const { auditIds } = await ok<Saved>(
      await move(child, { from: a.id, to: { unionId: b.id, version: b.version } }),
    );
    await ok(await call('POST', `/audit/${auditIds[0]}/revert`));
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
  });

  it('1人の親だけの子にも移せて、戻すと、そのとき作った組も残らない', async () => {
    const { me, first, a, child } = await twoMarriages();
    const other = await add('ほかの親');
    const saved = await ok<Saved>(await move(child, { from: a.id, to: { parents: [other] } }));
    expect(await parentsOf(child)).toEqual([[other]]);
    expect(saved.auditIds).toHaveLength(1);
    await ok(await undo(saved.auditIds));
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
    expect((await unions()).some((u) => u.partnerAId === other || u.partnerBId === other)).toBe(
      false,
    );
  });

  it('夫婦でない2人の子にするときは、組を1つ作る。もう夫婦なら、その夫婦の子にする', async () => {
    const { me, second, a, b, child } = await twoMarriages();
    const other = await add('ほかの親');
    const pair = await ok<Saved>(await move(child, { from: a.id, to: { parents: [me, other] } }));
    expect(await parentsOf(child)).toEqual([[me, other].sort()]);
    const joined = await ok<Saved>(
      await move(child, { from: pair.unionId, to: { parents: [second, me] } }),
    );
    expect(joined.unionId).toBe(b.id);
    // 新しいほうから続けて戻せる。
    await ok(await undo(joined.auditIds));
    await ok(await undo(pair.auditIds));
    expect((await coupleOf(me, second)).children).toHaveLength(0);
    expect(await coupleOf(me, other)).toBeUndefined();
  });

  it('自分や自分の子孫の子にはできず、何も変わらない', async () => {
    const { me, first, a, child } = await twoMarriages();
    const grand = await add('孫', { kind: 'child', personId: child });
    const own = await coupleOf(child, null);
    for (const to of [
      { unionId: own.id, version: own.version },
      { parents: [child] },
      { parents: [grand] },
      { parents: [me, grand] },
    ]) {
      const response = await move(child, { from: a.id, to });
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).toContain('循環');
    }
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
    expect(await coupleOf(me, grand)).toBeUndefined();
  });

  it('同じ人が二重に親になるつなぎ方は断る', async () => {
    const { me, a, b, child } = await twoMarriages();
    // 今の親のまま、もう1組として同じ人を足すことはできない。
    expect((await move(child, { from: null, to: { unionId: b.id, version: 1 } })).status).toBe(400);
    expect((await move(child, { from: a.id, to: { unionId: a.id, version: 1 } })).status).toBe(400);
    expect((await move(child, { from: a.id, to: { parents: [me, me] } })).status).toBe(400);
    expect(await parentsOf(child)).toHaveLength(1);
  });

  it('編集できない人は動かせない', async () => {
    const { a, b, child } = await twoMarriages();
    const to = { unionId: b.id, version: b.version };
    expect((await move(child, { from: a.id, to }, 'viewer')).status).toBe(403);
    expect((await call('POST', '/audit/revert', { ids: [randomUUID()] }, 'viewer')).status).toBe(
      403,
    );
    expect((await coupleOf(b.partnerAId!, b.partnerBId)).children).toHaveLength(0);
  });
});

describe('ほかの人と同時に編集したとき', () => {
  it('先に移されたり外されたりした子は、古い画面から動かせない', async () => {
    const { me, first, second, a, b, child } = await twoMarriages();
    const to = { unionId: b.id, version: b.version };
    await ok(await move(child, { from: a.id, to }));
    expect((await move(child, { from: a.id, to: { parents: [first] } })).status).toBe(409);
    expect(await parentsOf(child)).toEqual([[me, second].sort()]);
  });

  it('つなぐ先の夫婦が変わったり消えたりしていたら、断る', async () => {
    const { me, first, a, b, child } = await twoMarriages();
    await ok(await call('PATCH', `/unions/${b.id}`, { version: b.version, endReason: 'divorce' }));
    const stale = { from: a.id, to: { unionId: b.id, version: b.version } };
    expect((await move(child, stale)).status).toBe(409);
    await ok(await call('DELETE', `/unions/${b.id}`));
    expect((await move(child, stale)).status).toBe(409);
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
  });

  it('同時に2人が動かしても、片方だけが通る', async () => {
    const { a, b, child } = await twoMarriages();
    const other = await add('ほかの親');
    const results = await Promise.all([
      move(child, { from: a.id, to: { unionId: b.id, version: b.version } }),
      move(child, { from: a.id, to: { parents: [other] } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await parentsOf(child)).toHaveLength(1);
  });

  it('同時に互いを親にしようとしても、輪にはならない', async () => {
    const one = await add('一');
    const two = await add('二');
    const results = await Promise.all([
      move(one, { from: null, to: { parents: [two] } }),
      move(two, { from: null, to: { parents: [one] } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('あとから別の人が動かした子は、前の操作の「元に戻す」で動かない', async () => {
    const { me, second, a, b, child } = await twoMarriages();
    const other = await add('ほかの親');
    const mine = await ok<Saved>(await move(child, { from: a.id, to: { parents: [other] } }));
    await ok(await move(child, { from: mine.unionId, to: { unionId: b.id, version: b.version } }));
    expect((await undo(mine.auditIds)).status).toBe(409);
    expect(await parentsOf(child)).toEqual([[me, second].sort()]);
  });
});

describe('つなぐ操作の取り消し', () => {
  it('親子としてつないで、戻せる', async () => {
    const parent = await add('親');
    const child = await add('子');
    const saved = await ok<Saved>(
      await move(child, { from: null, to: { parents: [parent] }, relation: 'foster' }),
    );
    expect((await coupleOf(parent, null)).children).toMatchObject([{ relation: 'foster' }]);
    await ok(await undo(saved.auditIds));
    expect(await parentsOf(child)).toEqual([]);
  });

  it('夫婦としてつないで、戻せる。子が付いたあとは、子を先に戻すまで戻せない', async () => {
    const one = await add('一');
    const two = await add('二');
    const child = await add('子');
    const couple = await ok<{ auditIds: string[] }>(
      await call('POST', `/persons/${two}/relations`, { kind: 'spouse', personId: one }),
    );
    const union = await coupleOf(one, two);
    const link = await ok<Saved>(
      await move(child, { from: null, to: { unionId: union.id, version: union.version } }),
    );
    expect((await undo(couple.auditIds)).status).toBe(409);
    await ok(await undo(link.auditIds));
    await ok(await undo(couple.auditIds));
    expect(await coupleOf(one, two)).toBeUndefined();
  });

  it('関係の種類と、離婚の記録も戻せる', async () => {
    const { a, me, first, child } = await twoMarriages();
    const relation = await ok<Saved>(
      await call('PATCH', `/unions/${a.id}/children/${child}`, { relation: 'step' }),
    );
    const divorce = await ok<{ auditIds: string[] }>(
      await call('PATCH', `/unions/${a.id}`, { version: a.version, endReason: 'divorce' }),
    );
    await ok(await undo([...relation.auditIds, ...divorce.auditIds]));
    expect(await coupleOf(me, first)).toMatchObject({
      endReason: null,
      children: [{ relation: 'adopted' }],
    });
  });

  it('まとめて戻すとき、1つでも戻せなければ何も変えない', async () => {
    const { me, first, second, a, b, child } = await twoMarriages();
    const saved = await ok<Saved>(
      await move(child, { from: a.id, to: { unionId: b.id, version: b.version } }),
    );
    expect((await undo([randomUUID(), ...saved.auditIds])).status).toBe(404);
    expect(await parentsOf(child)).toEqual([[me, second].sort()]);
    await ok(await undo(saved.auditIds));
    expect(await parentsOf(child)).toEqual([[me, first].sort()]);
  });
});

describe('図の読み直し', () => {
  it('つながりの中身だけが変わっても、古い図を使い回させない', async () => {
    const { a, b, child } = await twoMarriages();
    const tag = async () => (await call('GET', '/tree')).headers.get('etag');
    const first = await tag();
    await ok(await call('PATCH', `/unions/${a.id}/children/${child}`, { relation: 'step' }));
    const second = await tag();
    expect(second).not.toBe(first);
    await ok(await move(child, { from: a.id, to: { unionId: b.id, version: b.version } }));
    expect(await tag()).not.toBe(second);
  });
});
