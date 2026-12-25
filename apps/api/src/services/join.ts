import { normalizePassphrase, type Role } from '@family-tree/shared';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { type AuthUser, auth, hashSecret, newToken, verifySecret } from '../auth.js';
import { getDb, schema } from '../db/index.js';
import { badRequest, tooManyRequests } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { logger } from '../logger.js';
import { recordAudit } from './audit.js';
import { notify } from './notices.js';

/**
 * 家族の合言葉での登録（/join）。
 * - 合言葉は Argon2id のハッシュだけを置く。もとの言葉は、DB にも履歴にもログにも残さない。
 * - 確かめるのと登録するのは、いつもこの中の1回の流れで行う。「前に正しかった」ことを示す札は渡さない。
 * - 入ってくる人は、はじめから編集者（家族がすぐに書けるように）。家系図の人物とはつながない。
 */

const table = schema.joinPassphrase;
/** 間違いを数える行の印（login_attempt の email の欄。メールアドレスとは重ならない）。 */
const ATTEMPT_KEY = 'join-passphrase';
/** 合言葉で入った人の役割。管理者より上は、オーナーが一覧であとから決める。 */
const JOIN_ROLE: Role = 'editor';
const SOURCE_WINDOW = 15 * 60 * 1000;
const TOTAL_WINDOW = 60 * 60 * 1000;
export const JOIN_LIMITS = { perSource: 10, total: 100 } as const;

/** 数えるときの接続元。IPv6 は、1軒に配られるまとまり（/64）で数える。 */
export function attemptSource(ip: string | null): string {
  if (!ip) return 'unknown';
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * 1回分の試しを、先に「間違い」として数えておく（同時にたくさん送っても、回数をごまかせない）。
 * 接続元ごとと、全体の両方で止める。止まっているあいだの試しは数えないので、時間がたてば必ず戻る。
 */
async function reserveAttempt(ip: string | null): Promise<string> {
  const source = attemptSource(ip);
  const id = await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ATTEMPT_KEY}))`);
    const now = Date.now();
    const recent = new Date(now - SOURCE_WINDOW);
    const [seen] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        // 期間の比べ方は、列の型にまかせる（gte を通すと Date がそのまま使える）。
        source: sql<number>`(count(*) filter (where ${and(
          eq(schema.loginAttempt.ipAddress, source),
          gte(schema.loginAttempt.createdAt, recent),
        )}))::int`,
      })
      .from(schema.loginAttempt)
      .where(
        and(
          eq(schema.loginAttempt.email, ATTEMPT_KEY),
          gte(schema.loginAttempt.createdAt, new Date(now - TOTAL_WINDOW)),
        ),
      );
    if (seen!.source >= JOIN_LIMITS.perSource || seen!.total >= JOIN_LIMITS.total) return null;
    const attempt = uuidv7();
    await tx
      .insert(schema.loginAttempt)
      .values({ id: attempt, email: ATTEMPT_KEY, ipAddress: source, succeeded: false });
    return attempt;
  });
  if (!id) {
    logger.warn('合言葉の間違いが続いたので、しばらく受け付けません');
    throw tooManyRequests(errorText.tooManyTries);
  }
  return id;
}

/** 合言葉が決まっていないときも、同じだけの時間をかけるための、だれも知らないハッシュ。 */
let decoy: Promise<string> | null = null;

/** 合言葉を確かめる。正しければ、いまの合言葉の印を返す。違う・決まっていないは区別しない。 */
export async function verifyPassphrase(passphrase: string, ip: string | null): Promise<string> {
  const attempt = await reserveAttempt(ip);
  const [row] = await getDb().select().from(table).limit(1);
  decoy ??= hashSecret(newToken());
  const matched = await verifySecret(row?.hash ?? (await decoy), normalizePassphrase(passphrase));
  if (!row || !matched) throw badRequest(errorText.joinWrong);
  await getDb().delete(schema.loginAttempt).where(eq(schema.loginAttempt.id, attempt));
  return row.generation;
}

export async function joinWithPassphrase(
  input: { passphrase: string; name: string; email: string; password: string },
  locale: AuthUser['locale'],
  ip: string | null,
): Promise<void> {
  const generation = await verifyPassphrase(input.passphrase, ip);
  const db = getDb();
  const created = await auth.api
    .signUpEmail({
      body: { email: input.email, password: input.password, name: input.name, locale },
    })
    .catch((error: unknown) => {
      const code = (error as { body?: { code?: string } }).body?.code ?? '';
      if (code.startsWith('USER_ALREADY_EXISTS')) throw badRequest(errorText.inviteEmailTaken);
      throw error;
    });
  const member = { id: created.user.id, name: input.name };

  // 作っているあいだに合言葉が変わったり止められたりしたら、なかったことにする。
  // 行を押さえて見るので、変える・止めるは、この前か後のどちらかに必ず分かれる。
  const kept = await db.transaction(async (tx) => {
    const [now] = await tx
      .select({ generation: table.generation })
      .from(table)
      .where(eq(table.generation, generation))
      .for('share');
    if (now) {
      await tx
        .update(schema.user)
        .set({ role: JOIN_ROLE, personId: null, locale })
        .where(eq(schema.user.id, member.id));
      return true;
    }
    await tx.delete(schema.user).where(eq(schema.user.id, member.id));
    return false;
  });
  if (!kept) throw badRequest(errorText.joinWrong);

  // ここから先は知らせるだけ。失敗しても、登録はすんでいる。
  try {
    await recordAudit(db, member, {
      action: 'create',
      entityType: 'user',
      entityId: member.id,
      after: { name: input.name, email: input.email, role: JOIN_ROLE, via: 'join' },
    });
    const owners = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(and(eq(schema.user.role, 'owner'), isNull(schema.user.disabledAt)));
    for (const owner of owners) await notify(db, owner.id, 'joined', { member });
  } catch (error) {
    logger.error({ err: error }, '合言葉での登録を、オーナーに知らせられませんでした');
  }
}

export async function passphraseStatus() {
  const [row] = await getDb()
    .select({ updatedAt: table.updatedAt, updatedBy: schema.user.name })
    .from(table)
    .leftJoin(schema.user, eq(schema.user.id, table.updatedByUserId))
    .limit(1);
  return { active: !!row, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
}

export async function setPassphrase(passphrase: string, user: AuthUser): Promise<void> {
  const values = {
    hash: await hashSecret(normalizePassphrase(passphrase)),
    generation: newToken(),
    updatedAt: new Date(),
    updatedByUserId: user.id,
  };
  await getDb().insert(table).values(values).onConflictDoUpdate({ target: table.id, set: values });
}

export async function stopPassphrase(): Promise<void> {
  await getDb().delete(table);
}
