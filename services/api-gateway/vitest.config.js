import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Heavy workspace imports under parallel turbo runs need headroom.
    testTimeout: 60000,
    hookTimeout: 60000,
    include: ['tests/**/*.test.js'],
    setupFiles: ['./tests/setup.js'],
  },
});
