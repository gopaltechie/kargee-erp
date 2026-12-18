import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AbilityService } from '../src/auth/ability.service.js';
import { PasswordService } from '../src/auth/password.service.js';

export const TEST_PASSWORD = 'correct-horse-battery-1';

export interface TestApp {
  app: INestApplication<App>;
  dataSource: DataSource;
  http: () => App;
  close: () => Promise<void>;
}

export async function createTestApp(controllers: Type[] = []): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return { app, dataSource: app.get(DataSource), http: () => app.getHttpServer(), close: () => app.close() };
}

/** Empties every table the tests write to, keeping the seeded permissions and built-in roles. */
export async function resetDatabase({ app, dataSource }: Pick<TestApp, 'app' | 'dataSource'>): Promise<void> {
  // Identity columns restart, so user ids are reused across tests; drop the cached permission rules with them.
  app.get(AbilityService).invalidate();
  await dataSource.query(`
    TRUNCATE receipt_lines, receipts, invoice_lines, invoices, dc_lines, dc_contracts, dc_grns, delivery_challans,
      grn_lines, grn_contracts, grns, contract_lines, contract_quotes, contracts, quote_lines, quotes,
      purchase_order_lines, purchase_orders, cost_efficiency_rolls, cost_efficiency_sheets,
      numbering_log, numbering_counters, numbering_series, lookup_options, machines, supplier_bank_accounts,
      suppliers, customer_contacts, customers, companies, refresh_tokens, user_roles, users
    RESTART IDENTITY CASCADE;
    DELETE FROM roles WHERE NOT is_system;
  `);
}

export async function createUser(
  { app, dataSource }: TestApp,
  username: string,
  roleNames: string[],
  options: { isActive?: boolean } = {},
): Promise<{ id: number; username: string; password: string }> {
  const hash = await app.get(PasswordService).hash(TEST_PASSWORD);
  const [{ id }] = await dataSource.query(
    'INSERT INTO users (username, name, password_hash, is_active) VALUES ($1, $1, $2, $3) RETURNING id',
    [username, hash, options.isActive ?? true],
  );
  if (roleNames.length > 0) {
    await dataSource.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = ANY($2::text[])', [
      id,
      roleNames,
    ]);
  }
  return { id, username, password: TEST_PASSWORD };
}

export async function login(testApp: TestApp, username: string, password = TEST_PASSWORD): Promise<request.Response> {
  const response = await request(testApp.http()).post('/v1/auth/login').send({ username, password });
  return response;
}

/** Creates a user with the given roles, signs in and returns the `Authorization` header value. */
export async function bearerFor(testApp: TestApp, username: string, roleNames: string[]): Promise<string> {
  await createUser(testApp, username, roleNames);
  const response = await login(testApp, username);
  if (response.status !== 200) throw new Error(`Test sign-in failed: ${response.status} ${JSON.stringify(response.body)}`);
  return `Bearer ${response.body.accessToken as string}`;
}
