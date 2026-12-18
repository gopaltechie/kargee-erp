import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module.js';
import { PasswordService, MIN_PASSWORD_LENGTH } from '../auth/password.service.js';

/**
 * Creates (or resets) the first administrator. The password comes from the environment, never from the
 * repository: ADMIN_USERNAME, ADMIN_NAME (optional) and ADMIN_PASSWORD (at least 12 characters).
 *   pnpm build && ADMIN_USERNAME=owner ADMIN_PASSWORD='...' pnpm admin:create
 */
const username = process.env.ADMIN_USERNAME;
const password = process.env.ADMIN_PASSWORD;
if (!username || !password || password.length < MIN_PASSWORD_LENGTH) {
  process.stderr.write(`Set ADMIN_USERNAME and ADMIN_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters).\n`);
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  const dataSource = app.get(DataSource);
  const hash = await app.get(PasswordService).hash(password);
  await dataSource.transaction(async (manager) => {
    const [existing] = await manager.query('SELECT id FROM users WHERE lower(username) = lower($1)', [username]);
    const userId: number = existing
      ? (await manager.query('UPDATE users SET password_hash = $2, is_active = true, token_version = token_version + 1 WHERE id = $1 RETURNING id', [existing.id, hash]))[0].id
      : (await manager.query('INSERT INTO users (username, name, password_hash) VALUES ($1, $2, $3) RETURNING id', [username, process.env.ADMIN_NAME ?? username, hash]))[0].id;
    await manager.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'Administrator' ON CONFLICT DO NOTHING`,
      [userId],
    );
  });
  process.stdout.write(`Administrator "${username}" is ready.\n`);
} finally {
  await app.close();
}
