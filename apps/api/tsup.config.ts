import { defineConfig } from 'tsup';

/**
 * APIとWorkerをNodeがそのまま実行できる形に束ねる。
 * ワークスペース内のパッケージ（TypeScriptのまま配布している）は取り込み、
 * 外部ライブラリはnode_modulesから読む。
 */
export default defineConfig({
  entry: {
    server: 'src/server.ts',
    worker: 'src/worker.ts',
    realtime: 'src/realtime.ts',
    'scripts/migrate': 'src/scripts/migrate.ts',
    'scripts/init-admin': 'src/scripts/init-admin.ts',
    // make backup と make restore が、外から呼ぶ。
    'services/backup': 'src/services/backup.ts',
    'scripts/restore-photos': 'src/scripts/restore-photos.ts',
    'scripts/backfill-place-names': 'src/scripts/backfill-place-names.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: false,
  dts: false,
  // chess.js は @family-tree/plaza だけが使うので、api の node_modules にはない。一緒に束ねる。
  noExternal: [/^@family-tree\//, 'chess.js'],
  // 起動時にマイグレーションのSQLを探す基準を dist からにする。
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
});
