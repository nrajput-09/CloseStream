import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/frontend/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'tests/e2e/**', 'node_modules/**', 'dist/**'],
  },
});
