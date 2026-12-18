import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // tes API memakai satu database bersama -> jalankan berurutan
    fileParallelism: false,
    testTimeout: 20_000,
    coverage: { provider: 'v8', include: ['src/**'], exclude: ['src/index.ts', 'src/openapi/generate.ts'] },
  },
});
