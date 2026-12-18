import { defineConfig } from 'vitest/config';

// The e2e suite talks to a real PostgreSQL: `pnpm db:up` starts the one in docker-compose.yml.
// The defaults below are the compose container's throwaway credentials and a throwaway signing key used only by
// tests; CI or another machine overrides them from the environment. Tests run against their own database
// (`kargee_test`), created and migrated by test/global-setup.ts, never against the development database.
process.env.DB_HOST ??= '127.0.0.1';
process.env.DB_PORT ??= '5432';
process.env.DB_USER ??= 'kargee';
process.env.DB_PASSWORD ??= 'kargee_dev';
process.env.TEST_DB_NAME ??= 'kargee_test';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Files share one database, so they run one after another.
    fileParallelism: false,
    env: {
      DB_HOST: process.env.DB_HOST,
      DB_PORT: process.env.DB_PORT,
      DB_USER: process.env.DB_USER,
      DB_PASSWORD: process.env.DB_PASSWORD,
      DB_NAME: process.env.TEST_DB_NAME,
      JWT_SECRET: process.env.JWT_SECRET ?? 'test-only-signing-key-not-a-secret-0123456789',
      AUTH_RATE_LIMIT_PER_MINUTE: '10000',
    },
  },
});
