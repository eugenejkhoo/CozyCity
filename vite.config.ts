import { defineConfig } from 'vitest/config';

export default defineConfig({
  // MapLibre alone is ~1.1 MB minified (~300 KB gzipped); that's expected.
  build: { chunkSizeWarningLimit: 1800 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
