import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // Heavy workspace imports under parallel turbo runs need headroom.
    testTimeout: 60000,
    hookTimeout: 60000,
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'tests/', '**/*.test.js', '**/*.spec.js'],
    },
    include: ['tests/**/*.test.js'],
  },
});
