import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.itest.ts'],
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    // DBを共有するので直列に走らせる。
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
