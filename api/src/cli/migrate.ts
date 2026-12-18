import { validateDbEnv } from '../config/env.validation.js';
import { runMigrations } from '../database/migrate.js';

// Run as a release step: `pnpm build && pnpm migrate`. Reads DB_* from the environment (or `.env` via --env-file).
const applied = await runMigrations(validateDbEnv(process.env));
process.stdout.write(applied.length > 0 ? `Applied: ${applied.join(', ')}\n` : 'Database is up to date.\n');
