import { fileURLToPath } from 'node:url';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { selfHostedFonts } from './scripts/fonts.ts';

/**
 * 開発サーバでは Service Worker を使わない。
 *
 * ただし何もしないと、SPAのフォールバックが `/sw.js` にHTMLを返してしまう。
 * 一度でも本番ビルドを同じポートで開いていると、ブラウザに残ったSWが
 * 更新に失敗してそのまま居座り、古いビルドを配り続ける（画面が何も変わらなくなる）。
 * そこで、外れるためだけのSWを返して、確実に自分を消してもらう。
 */
function serviceWorkerEscapeHatch(): Plugin {
  const script = [
    "self.addEventListener('install', () => self.skipWaiting());",
    "self.addEventListener('activate', (event) => {",
    '  event.waitUntil(',
    '    (async () => {',
    '      await self.registration.unregister();',
    '      const keys = await caches.keys();',
    '      await Promise.all(keys.map((key) => caches.delete(key)));',
    "      const windows = await self.clients.matchAll({ type: 'window' });",
    '      for (const client of windows) client.navigate(client.url);',
    '    })(),',
    '  );',
    '});',
  ].join('\n');

  return {
    name: 'service-worker-escape-hatch',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_request, response) => {
        response.setHeader('Content-Type', 'text/javascript');
        response.setHeader('Cache-Control', 'no-store');
        response.end(script);
      });
    },
  };
}

/** ホーム画面に追加したときの名前。題字（messages の app_name）とそろえる。 */
const manifestNames = {
  ja: { name: '家系図', description: '家族の資料館' },
  en: { name: 'Family Tree', description: 'Your family’s own archive' },
  ru: { name: 'Корни', description: 'Семейный архив' },
};

const manifestFor = (locale: keyof typeof manifestNames) => ({
  // どの言語で追加しても、同じ1つのアプリとして扱われるように。
  id: '/',
  name: manifestNames[locale].name,
  short_name: manifestNames[locale].name,
  description: manifestNames[locale].description,
  lang: locale,
  start_url: '/',
  display: 'standalone' as const,
  background_color: '#080607',
  theme_color: '#080607',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
});

/** 言語ごとのマニフェスト（/manifest.ru.webmanifest など）。画面が、選んだ言語のものに差し替える。 */
function localizedManifests(): Plugin {
  return {
    name: 'localized-manifests',
    apply: 'build',
    generateBundle() {
      for (const locale of Object.keys(manifestNames) as (keyof typeof manifestNames)[])
        this.emitFile({
          type: 'asset',
          fileName: `manifest.${locale}.webmanifest`,
          source: JSON.stringify(manifestFor(locale)),
        });
    },
  };
}

const apiTarget = process.env.VITE_API_URL ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [
    serviceWorkerEscapeHatch(),
    selfHostedFonts(),
    // 手元のデモを同じネットワークの別の端末から開くとき（`make demo DEMO_HOST=0.0.0.0`）は、
    // 自己署名の HTTPS で配る。ディープライン（Godot の Web 書き出し）は HTTPS でないと動かないため。
    ...(process.env.DEMO_HTTPS === '1' ? [basicSsl()] : []),
    react(),
    tailwindcss(),
    // 画面の文言はParaglideで型付きに（要件 6章）。使う文言だけがバンドルされる。
    // strategy は package.json の `paraglide`（型チェックやテストの前に作り直すもの）とそろえる。
    // そろっていないと、開発中に型チェックを走らせたとき、画面が選んだ言語を読まなくなる。
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/paraglide',
      strategy: ['localStorage', 'preferredLanguage', 'baseLocale'],
    }),
    localizedManifests(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: manifestFor('ja'),
      workbox: {
        // 写真は署名付きURLで失効するのでキャッシュしない。画面の骨格だけ持つ。
        // 書体は文字の範囲ごとに数百あるので、先には取り込まず、使ったぶんだけを下で残す。
        globPatterns: ['**/*.{js,css,html,svg}'],
        // ひろばはつながっているときしか遊べないので、3Dの描画ライブラリは先に取り込まない。
        // 立体の家系図（試作）も、開いた人にだけ届ける。
        // ディープライン（Godot の Web 書き出し、#61）も、ひろばの中でしか遊ばないので取り込まない。
        globIgnores: ['**/three-*.js', '**/PlazaPage-*.js', '**/Tree3DPage-*', 'games/**'],
        // ディープラインは iframe で開くページなので、アプリの画面（index.html）に置き換えない。
        navigateFallbackDenylist: [/^\/api/, /^\/img/, /^\/games\//],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/[\w.-]+\.woff2$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // 地球儀の国境データ。地図を一度開けば、電波がなくても陸地は描ける。
            urlPattern: /\/assets\/(countries-[\w-]+\.json|night-world-[\w-]+\.webp)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'atlas', expiration: { maxEntries: 4 } },
          },
          {
            // ひろばの建物の形と質感。名前に中身のしるしが付くので、一度読めば読み直さない。
            urlPattern: /\/assets\/(world-[\w-]+\.bin|surfaces-(color|normal)-[\w-]+\.webp)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'plaza', expiration: { maxEntries: 6 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      // ひろばの WebSocket（/api/v1/plaza/ws）も同じ口で通す。
      '/api': { target: apiTarget, changeOrigin: true, ws: true },
      '/img': { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true, ws: true },
      '/img': { target: apiTarget, changeOrigin: true },
    },
  },
  // 地図の worker（MapLibre）は ES モジュールのまま束ねる。
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    // 小さな書体を CSS に埋め込むと、使わない文字まで全員に届いてしまう。
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rollupOptions: {
      output: {
        manualChunks: {
          canvas: ['@xyflow/react'],
          motion: ['motion'],
          three: ['three'],
        },
      },
    },
  },
});
