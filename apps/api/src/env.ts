import { DEFAULT_FAMILY_NAME } from '@family-tree/shared';
import { z } from 'zod';

/**
 * 環境変数。足りない値があれば起動時に落として、設定ミスを本番まで持ち込まない。
 * 既定値は `make setup` が作る `.env` と合わせてある。
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /** 例: postgres://family:pass@postgres:5432/family_tree */
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /** ブラウザから見えるアプリのURL。招待リンクやメールの本文に使う。 */
  APP_URL: z.url().default('http://localhost:5173'),
  /**
   * APP_URL のほかに、ログインとひろばの接続を許す送信元（カンマ区切り）。
   * 手元のデモを、同じネットワークのスマホなどから開くときに使う（`make demo DEMO_HOST=0.0.0.0`）。
   */
  EXTRA_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  /** Cookieとトークンの署名に使う秘密鍵。`make setup` が生成する。 */
  AUTH_SECRET: z.string().min(32),
  /** ログイン状態を保つ日数（要件 5章：最大90日）。 */
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(90),

  SMTP_HOST: z.string().default('mailpit'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z.stringbool().default(false),
  MAIL_FROM: z.string().default('家系図 <no-reply@example.com>'),

  S3_ENDPOINT: z.string().default('http://garage:3900'),
  S3_REGION: z.string().default('garage'),
  S3_BUCKET: z.string().default('family-photos'),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  /** パス形式のエンドポイント（Garage / MinIO互換）。 */
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  /** ブラウザから直接PUTするときに使う公開エンドポイント。 */
  S3_PUBLIC_ENDPOINT: z.string().optional(),

  /** imgproxy の署名鍵。写真URLの署名に使う。 */
  IMGPROXY_URL: z.string().default('http://imgproxy:8080'),
  /** サーバーの中から imgproxy を呼ぶときの宛先（IMGPROXY_URL は画面から見た道）。 */
  IMGPROXY_INTERNAL_URL: z.string().default('http://imgproxy:8080'),
  IMGPROXY_KEY: z.string().default(''),
  IMGPROXY_SALT: z.string().default(''),
  /** 画像URLの有効期間（秒）。要件 5章「数時間で失効」。 */
  MEDIA_URL_TTL: z.coerce
    .number()
    .int()
    .min(60)
    .default(3 * 60 * 60),

  /** 一族の表示名とアクセント色（管理画面から変更できる既定値）。 */
  FAMILY_NAME: z.string().default(DEFAULT_FAMILY_NAME),
  ACCENT_COLOR: z.string().default('#3F5B4A'),

  /**
   * S3を用意しない手元での置き場所。本番では使わない（下の `useLocalMedia` 参照）。
   */
  LOCAL_MEDIA_DIR: z.string().default('.media'),

  /**
   * 住所から緯度経度を引く先（OpenStreetMapのNominatim）。
   * 空にすると地名の検索を止められる。外に問い合わせたくない一族向け。
   */
  GEOCODER_URL: z.string().default('https://nominatim.openstreetmap.org/search'),

  /**
   * ひろば（WebSocket）をどこで受けるか。
   * embedded: APIサーバーが一緒に受ける（1台で動かすとき・開発時）。
   * separate: 専用の realtime サービスが受ける（APIの台数を増やす本番）。
   */
  REALTIME_MODE: z.enum(['embedded', 'separate']).default('embedded'),

  /**
   * 遊び（トロッコなど）の乱数を、1局ごとに同じ並びにする（E2E 用、#33）。本番では使わない。
   */
  PLAZA_GAME_SEED: z.coerce.number().int().optional(),

  /** OpenTelemetry は既定で無効（要件 4章）。 */
  OTEL_ENABLED: z.stringbool().default(false),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`環境変数の設定に問題があります:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export function env(): Env {
  if (!cached) cached = loadEnv();
  return cached;
}

export function isProduction(): boolean {
  return env().NODE_ENV === 'production';
}

/**
 * S3の設定が無いときだけ、写真をAPIサーバーのディスクに置く。
 *
 * これは手元で動かすためのもので、本番では必ずS3互換のストレージを使う。
 * ディスクに置くとAPIが状態を持ってしまい、台数を増やせなくなるため
 * （要件 3章）、本番では有効にならないようにしてある。
 */
export function useLocalMedia(): boolean {
  return !isProduction() && env().S3_ACCESS_KEY_ID.trim() === '';
}
