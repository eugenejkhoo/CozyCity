import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves a project site under /<repo>/; the deploy workflow sets BASE_PATH.
  base: process.env.BASE_PATH || '/',
  // MapLibre and three.js together are ~1.7 MB minified (~450 KB gzipped); that's expected.
  build: { chunkSizeWarningLimit: 1800 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
