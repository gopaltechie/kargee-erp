import { DataSource } from 'typeorm';
import type { DbEnv } from '../config/env.validation.js';
import { buildDataSourceOptions } from './data-source-options.js';

/** Applies every pending migration, each in its own transaction, and returns the names it ran. */
export async function runMigrations(env: DbEnv): Promise<string[]> {
  const dataSource = new DataSource({ ...buildDataSourceOptions(env), migrationsTransactionMode: 'each' });
  await dataSource.initialize();
  try {
    const applied = await dataSource.runMigrations();
    return applied.map((migration) => migration.name);
  } finally {
    await dataSource.destroy();
  }
}
