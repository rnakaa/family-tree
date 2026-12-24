import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { defaultLocale, type Locale, locales, type Role } from '@family-tree/shared';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { and, desc, eq, gte } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { getDb, schema } from './db/index.js';
import { env, isProduction } from './env.js';
import { logger } from './logger.js';
import { mailTemplates, sendMail } from './services/mail.js';
import { siteFamilyName } from './services/site.js';

/**
 * Argon2id（要件 5章）。OWASPの推奨に沿った控えめな設定で、
 * メモリ2GBのVPSでも同時ログインに耐える。
 */
const argon2Options = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

/**
 * 管理者が発行した再設定リンクを受け取るための一時置き場。
 * `requestPasswordReset` を呼ぶと sendResetPassword が同期的に走るので、
 * その中で書き込まれたURLをすぐ取り出す。
 */
const capturedResetLinks = new Map<string, string>();
let captureMode = false;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** 同じアカウントへの連続失敗に待ち時間を入れる（ロックはしない、要件 5章）。 */
export async function loginDelaySeconds(email: string): Promise<number> {
  const db = getDb();
  const since = new Date(Date.now() - 15 * 60 * 1000);
  const rows = await db
    .select({ succeeded: schema.loginAttempt.succeeded })
    .from(schema.loginAttempt)
    .where(
      and(
        eq(schema.loginAttempt.email, email.toLowerCase()),
        gte(schema.loginAttempt.createdAt, since),
      ),
    )
    .orderBy(desc(schema.loginAttempt.createdAt))
    .limit(30);
  let failures = 0;
  for (const row of rows) {
    if (row.succeeded) break;
    failures++;
  }
  if (failures < 10) return 0;
  // 10回目以降は 5秒、15秒、30秒…と伸ばし、最大5分で頭打ちにする。
  return Math.min(300, 5 * 2 ** Math.min(6, failures - 10));
}

export async function recordLoginAttempt(
  email: string,
  succeeded: boolean,
  ipAddress?: string,
): Promise<void> {
  await getDb()
    .insert(schema.loginAttempt)
    .values({ id: uuidv7(), email: email.toLowerCase(), succeeded, ipAddress: ipAddress ?? null });
}

async function issueResetCode(email: string, token: string): Promise<string> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await getDb()
    .insert(schema.resetCodes)
    .values({
      id: uuidv7(),
      email: email.toLowerCase(),
      codeHash: hashToken(code),
      token,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
  return code;
}

/** 6桁コードから再設定トークンを引く。 */
export async function redeemResetCode(email: string, code: string): Promise<string | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.resetCodes)
    .where(
      and(
        eq(schema.resetCodes.email, email.toLowerCase()),
        gte(schema.resetCodes.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.resetCodes.createdAt))
    .limit(5);
  const wanted = hashToken(code);
  for (const row of rows) {
    if (row.usedAt) continue;
    if (!safeEqual(row.codeHash, wanted)) continue;
    await db
      .update(schema.resetCodes)
      .set({ usedAt: new Date() })
      .where(eq(schema.resetCodes.id, row.id));
    return row.token;
  }
  return null;
}

/**
 * CSRF対策で許可する送信元。`localhost` と `127.0.0.1` は同じ場所なので、
 * どちらで開いてもログインできるようにしておく（手元で開発するときの詰まりどころ）。
 * EXTRA_ORIGINS に書いた送信元も許す。
 */
export function trustedOrigins(): string[] {
  const appUrl = env().APP_URL;
  const origins = new Set([appUrl, ...env().EXTRA_ORIGINS]);
  try {
    const url = new URL(appUrl);
    if (url.hostname === 'localhost') {
      url.hostname = '127.0.0.1';
      origins.add(url.origin);
    } else if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost';
      origins.add(url.origin);
    }
  } catch {
    // APP_URL は起動時に検証済みなので、ここには来ない。
  }
  return [...origins];
}

export const auth = betterAuth({
  appName: 'family-tree',
  baseURL: env().APP_URL,
  basePath: '/api/auth',
  secret: env().AUTH_SECRET,
  trustedOrigins: trustedOrigins(),
  database: drizzleAdapter(getDb(), { provider: 'pg', schema, camelCase: true }),
  advanced: {
    database: { generateId: () => uuidv7() },
    cookiePrefix: 'family_tree',
    useSecureCookies: isProduction(),
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
  },
  emailAndPassword: {
    enabled: true,
    // 身内限定なので自由登録はできない（要件 5章）。
    // ライブラリ側は有効のままにし、HTTPの /sign-up は app.ts で塞ぐ。
    // ユーザーを作れるのは招待を確認したサーバー側の経路と `make init-admin` だけ。
    disableSignUp: false,
    minPasswordLength: 8,
    maxPasswordLength: 200,
    autoSignIn: true,
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 30 * 60,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: (password) => argon2Hash(password, argon2Options),
      verify: ({ hash, password }) => argon2Verify(hash, password, argon2Options),
    },
    sendResetPassword: async ({ user, url, token }, request) => {
      const code = await issueResetCode(user.email, token);
      if (captureMode) {
        capturedResetLinks.set(user.email.toLowerCase(), url);
        return;
      }
      // 頼んだ人がいま見ている画面の言語で送る。わからなければ、アカウントの言語。
      const shown = locales.find((locale) => locale === request?.headers.get('x-locale'));
      const locale = shown ?? (user as { locale?: Locale }).locale ?? defaultLocale;
      const template = mailTemplates(locale).reset(await siteFamilyName(locale), url, code);
      await sendMail({ to: user.email, ...template });
    },
  },
  session: {
    expiresIn: env().SESSION_DAYS * 24 * 60 * 60,
    // 使うたびに延長する（要件 5章「ログインしたままにする」）。
    updateAge: 24 * 60 * 60,
    // セッションはDBに置き、APIサーバーのメモリには何も持たない（要件 3章）。
    cookieCache: { enabled: false },
  },
  user: {
    additionalFields: {
      role: { type: 'string', defaultValue: 'viewer', input: false },
      personId: { type: 'string', required: false, input: false },
      locale: { type: 'string', defaultValue: defaultLocale, input: true },
      theme: { type: 'string', defaultValue: 'system', input: true },
      textSize: { type: 'string', defaultValue: 'normal', input: true },
      calendarPreference: { type: 'string', defaultValue: 'gregorian', input: true },
      notifyAnniversaries: { type: 'boolean', defaultValue: false, input: true },
      notifyPlaza: { type: 'boolean', defaultValue: true, input: true },
      disabledAt: { type: 'date', required: false, input: false },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    storage: 'database',
    customRules: {
      // ログインは下の hooks でアカウント単位に数えるので、
      // ここのIP単位の制限は「明らかな機械的な連打」だけを止める幅にしておく。
      // 家族が同じ回線から使うので、厳しすぎると巻き添えになる。
      '/sign-in/email': { window: 60, max: 20 },
      '/request-password-reset': { window: 300, max: 5 },
    },
  },
  hooks: {
    /**
     * 同じアカウントへの連続失敗に待ち時間を入れる（要件 5章）。
     * アカウントのロックはしない。身内のアプリで締め出すと復旧が大変なため。
     */
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-in/email') return;
      const email = (ctx.body as { email?: string } | undefined)?.email;
      if (!email) return;
      const wait = await loginDelaySeconds(email);
      if (wait > 0) {
        throw new APIError('TOO_MANY_REQUESTS', {
          message: `続けて間違えたため、${wait}秒ほど待ってからお試しください。`,
          code: 'TOO_MANY_LOGIN_ATTEMPTS',
          retryAfter: wait,
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-in/email') return;
      const email = (ctx.body as { email?: string } | undefined)?.email;
      if (!email) return;
      const succeeded = !!ctx.context.newSession;
      await recordLoginAttempt(
        email,
        succeeded,
        ctx.request?.headers.get('x-forwarded-for') ?? undefined,
      );
    }),
  },
});

export type Auth = typeof auth;
export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>;

/** メールを送らずに再設定リンクだけを作る（管理者がLINEなどで手渡す運用）。 */
export async function createResetLink(email: string): Promise<string | null> {
  captureMode = true;
  try {
    await auth.api.requestPasswordReset({
      body: { email, redirectTo: `${env().APP_URL}/reset-password` },
    });
    return capturedResetLinks.get(email.toLowerCase()) ?? null;
  } catch (error) {
    logger.error({ err: error }, '再設定リンクの発行に失敗しました');
    return null;
  } finally {
    captureMode = false;
    capturedResetLinks.delete(email.toLowerCase());
  }
}

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  personId: string | null;
  locale: Locale;
  theme: 'system' | 'light' | 'dark';
  textSize: 'normal' | 'large';
  calendarPreference: 'gregorian' | 'wareki';
  notifyAnniversaries: boolean;
  notifyPlaza: boolean;
}
