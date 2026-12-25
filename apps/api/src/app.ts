import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { auth } from './auth.js';
import { env } from './env.js';
import { errorText } from './i18n/errors.js';
import { type AppVariables, requireAuth, withSession } from './middleware/context.js';
import { errorHandler, errorLocale, requestLogger } from './middleware/error.js';
import { buildOpenApiDocument, renderApiIndex } from './openapi.js';
import { adminRoutes } from './routes/admin.js';
import { answerRoutes } from './routes/answers.js';
import { eventRoutes } from './routes/events.js';
import { gedcomRoutes } from './routes/gedcom.js';
import { healthRoutes } from './routes/health.js';
import { invitationRoutes } from './routes/invitations.js';
import { joinAdminRoutes, joinRoutes } from './routes/join.js';
import { kinshipRoutes } from './routes/kinship.js';
import { meRoutes } from './routes/me.js';
import { onboardingRoutes } from './routes/onboarding.js';
import { personRoutes } from './routes/persons.js';
import { photoRoutes } from './routes/photos.js';
import { plazaRoutes } from './routes/plaza.js';
import { profileRoutes } from './routes/profile.js';
import { questionRoutes } from './routes/questions.js';
import { searchRoutes } from './routes/search.js';
import { selfRoutes } from './routes/self.js';
import { treeRoutes } from './routes/tree.js';
import { unionRoutes } from './routes/unions.js';
import { viewRoutes } from './routes/views.js';

export function createApp() {
  const app = new Hono<{ Variables: AppVariables }>();

  app.onError(errorHandler);
  app.use('*', secureHeaders());
  app.use('*', requestLogger);
  // 本番は Caddy が同一オリジンで配信するので CORS は開発時だけ効く。
  app.use('/api/*', cors({ origin: env().APP_URL, credentials: true }));
  app.use('/api/*', withSession);
  // 家族の記録が、途中のサーバー（CDNなど）やブラウザに残らないようにする。
  app.use('/api/*', async (c, next) => {
    await next();
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'private, no-store');
  });

  app.route('/', healthRoutes);

  // 自由登録は閉じる。アカウントを作れるのは招待経路と `make init-admin` だけ（要件 5章）。
  app.all('/api/auth/sign-up/*', (c) =>
    c.json(
      { error: { code: 'signup_disabled', message: errorText.signupDisabled[errorLocale(c)] } },
      403,
    ),
  );
  // Better Auth（ログイン・ログアウト・パスワード再設定）。
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  // ログイン前でも通れるのは、招待の確認・合言葉での登録・パスワード再設定の補助だけ。
  const open = new Hono<{ Variables: AppVariables }>();
  open.route('/', invitationRoutes);
  open.route('/', joinRoutes);
  open.route('/', meRoutes);
  app.route('/api/v1', open);

  // ここから先はすべてログインが必要（要件 1章）。
  const guarded = new Hono<{ Variables: AppVariables }>();
  guarded.use('*', requireAuth);
  // 仕様書はコードから生成する（要件 3章）。口の一覧も、ログインした人だけに見せる。
  guarded.get('/openapi.json', (c) => c.json(buildOpenApiDocument(`${env().APP_URL}/api/v1`)));
  guarded.get('/docs', (c) => c.html(renderApiIndex()));
  guarded.route('/', treeRoutes);
  guarded.route('/', personRoutes);
  guarded.route('/', unionRoutes);
  guarded.route('/', profileRoutes);
  guarded.route('/', photoRoutes);
  guarded.route('/', questionRoutes);
  guarded.route('/', answerRoutes);
  guarded.route('/', searchRoutes);
  guarded.route('/', kinshipRoutes);
  guarded.route('/', viewRoutes);
  guarded.route('/', gedcomRoutes);
  guarded.route('/', adminRoutes);
  guarded.route('/', joinAdminRoutes);
  guarded.route('/', eventRoutes);
  guarded.route('/', plazaRoutes);
  guarded.route('/', onboardingRoutes);
  guarded.route('/', selfRoutes);
  app.route('/api/v1', guarded);

  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: errorText.notFound[errorLocale(c)] } }, 404),
  );
  return app;
}
