import { type Role, roleAtLeast } from '@family-tree/shared';
import type { Context, MiddlewareHandler } from 'hono';
import { type AuthUser, auth } from '../auth.js';
import { forbidden, unauthorized } from '../errors.js';

export interface AppVariables {
  user: AuthUser | null;
  sessionId: string | null;
  requestId: string;
}

export type AppContext = Context<{ Variables: AppVariables }>;

/** セッションCookieからユーザーを読む。すべてのリクエストで動かす。 */
export const withSession: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (session?.user && !(session.user as { disabledAt?: Date | null }).disabledAt) {
    const raw = session.user as Record<string, unknown>;
    c.set('user', {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name ?? null,
      role: (raw.role as Role) ?? 'viewer',
      personId: (raw.personId as string | null) ?? null,
      locale: (raw.locale as AuthUser['locale']) ?? 'ja',
      theme: (raw.theme as AuthUser['theme']) ?? 'system',
      textSize: (raw.textSize as AuthUser['textSize']) ?? 'normal',
      calendarPreference: (raw.calendarPreference as AuthUser['calendarPreference']) ?? 'gregorian',
      notifyAnniversaries: Boolean(raw.notifyAnniversaries),
    });
    c.set('sessionId', session.session.id);
  } else {
    c.set('user', null);
    c.set('sessionId', null);
  }
  await next();
};

/** すべてのページとAPIはログインが必要（要件 1章）。 */
export const requireAuth: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  if (!c.get('user')) throw unauthorized();
  await next();
};

export function requireRole(minimum: Role): MiddlewareHandler<{ Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) throw unauthorized();
    if (!roleAtLeast(user.role, minimum)) throw forbidden();
    await next();
  };
}

export function currentUser(c: AppContext): AuthUser {
  const user = c.get('user');
  if (!user) throw unauthorized();
  return user;
}
