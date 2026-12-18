import pg from 'pg';
import { runMigrations } from '../src/database/migrate.js';
import { validateDbEnv } from '../src/config/env.validation.js';

/**
 * Prepares an isolated test database once per run: creates `<DB_NAME>_test` if needed and applies the migrations.
 * The tests then use it through DB_NAME (the config points the app at the same name).
 */
export default async function setup(): Promise<void> {
  const env = validateDbEnv({ ...process.env, DB_NAME: process.env.TEST_DB_NAME });
  const admin = new pg.Client({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: 'postgres',
  });
  await admin.connect();
  try {
    const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [env.DB_NAME]);
    if (found.rowCount === 0) {
      // Identifier comes from our own config and is quoted, never from a request.
      await admin.query(`CREATE DATABASE "${env.DB_NAME.replace(/"/g, '""')}"`);
    }
  } finally {
    await admin.end();
  }
  await runMigrations(env);
}
