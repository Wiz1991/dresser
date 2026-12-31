import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'apps/web/src/**/__tests__/*.test.ts',
    ],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 120000,
    hookTimeout: 60000,
  },
});
