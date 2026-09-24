import { defineConfig, devices } from '@playwright/test';

// ポートは環境に合わせて変えられるようにしておく。
// 3000 や 4173 が他のアプリで埋まっている手元でも動かせるように。
const apiPort = process.env.E2E_API_PORT ?? process.env.PORT ?? '3000';
const webPort = process.env.E2E_WEB_PORT ?? '4173';
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${webPort}`;

/**
 * 画面の自動テスト（要件 11章 CI）。
 * スマホとPCの両方で一通り操作でき、見た目が崩れていないことを確かめる。
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' },
  },
  use: {
    baseURL,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // GPUのないCIでも、地図とひろば（WebGL）を描けるようにする。
    launchOptions: {
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle'],
    },
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'pc',
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 820 },
        storageState: 'tests/e2e/.auth/state.json',
      },
    },
    {
      name: 'sp',
      dependencies: ['setup'],
      use: { ...devices['Pixel 7'], storageState: 'tests/e2e/.auth/state.json' },
    },
    // ログイン前の画面は、セッションを持たない状態で確かめる。
    { name: 'anon', testMatch: /anonymous\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ],
  // E2E_BASE_URL を渡したときは、すでに動いているものに向ける（手元の `make demo` など）。
  // 渡さないときは、APIと画面を両方ここで立ち上げる（CIはこちら）。
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'pnpm --filter @family-tree/api dev',
          url: `http://127.0.0.1:${apiPort}/healthz`,
          reuseExistingServer: true,
          timeout: 120_000,
          stdout: 'pipe',
        },
        {
          command: `pnpm run build && pnpm exec vite preview --port ${webPort} --host 127.0.0.1`,
          url: baseURL,
          reuseExistingServer: true,
          timeout: 180_000,
        },
      ],
});
