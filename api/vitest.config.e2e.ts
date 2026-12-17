import { defineConfig } from 'vitest/config';

// The e2e suite talks to a real PostgreSQL: `pnpm db:up` starts the one in docker-compose.yml.
// These are the compose container's throwaway defaults; CI or another machine overrides them from the environment.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: {
      DB_HOST: process.env.DB_HOST ?? '127.0.0.1',
      DB_PORT: process.env.DB_PORT ?? '5432',
      DB_NAME: process.env.DB_NAME ?? 'kargee',
      DB_USER: process.env.DB_USER ?? 'kargee',
      DB_PASSWORD: process.env.DB_PASSWORD ?? 'kargee_dev',
    },
  },
});
