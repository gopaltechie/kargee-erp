import type { DataSourceOptions } from 'typeorm';
import type { DbEnv } from '../config/env.validation.js';
import { migrations } from '../migrations/index.js';
import { SnakeNamingStrategy } from './snake-naming.strategy.js';

export type PostgresConnectionOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

/** One place that turns validated settings into TypeORM options; the app and the migration CLI both use it. */
export function buildDataSourceOptions(env: DbEnv): PostgresConnectionOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: env.DB_SSL,
    synchronize: false,
    migrationsRun: false,
    migrations,
    namingStrategy: new SnakeNamingStrategy(),
  };
}
