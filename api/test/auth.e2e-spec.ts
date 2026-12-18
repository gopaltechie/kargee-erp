import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { type TestApp, bearerFor, createTestApp, createUser, login, resetDatabase, TEST_PASSWORD } from './helpers.js';

/** A route that declares no access rule, to prove the guard fails closed. */
@Controller({ path: 'undeclared', version: '1' })
class UndeclaredController {
  @Get()
  index(): { ok: true } {
    return { ok: true };
  }
}

describe('Authentication and permissions (e2e, real PostgreSQL)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp([UndeclaredController]);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t);
  });

  describe('sign in', () => {
    it('returns an access token and a refresh token for valid credentials', async () => {
      await createUser(t, 'owner', ['Administrator']);

      const response = await login(t, 'owner');

      expect(response.status).toBe(200);
      expect(response.body.accessToken).toEqual(expect.any(String));
      expect(response.body.refreshToken).toMatch(/^[0-9a-f-]{36}\.[\w-]+$/);
      expect(response.body.expiresIn).toBe(900);
    });

    it('matches the user name case-insensitively', async () => {
      await createUser(t, 'Owner', ['Administrator']);

      expect((await login(t, 'OWNER')).status).toBe(200);
    });

    it('gives the same 401 for a wrong password, an unknown user and an inactive user', async () => {
      await createUser(t, 'owner', ['Administrator']);
      await createUser(t, 'gone', ['Administrator'], { isActive: false });

      const wrong = await login(t, 'owner', 'not-the-password');
      const unknown = await login(t, 'nobody');
      const inactive = await login(t, 'gone');

      for (const response of [wrong, unknown, inactive]) {
        expect(response.status).toBe(401);
        expect(response.body.detail).toBe('Invalid username or password');
      }
    });

    it('never stores or returns the password hash', async () => {
      await createUser(t, 'owner', ['Administrator']);
      const auth = `Bearer ${(await login(t, 'owner')).body.accessToken as string}`;

      const me = await request(t.http()).get('/v1/auth/me').set('Authorization', auth).expect(200);
      const users = await request(t.http()).get('/v1/users').set('Authorization', auth).expect(200);

      expect(JSON.stringify(me.body)).not.toMatch(/argon2|passwordHash|password_hash/);
      expect(JSON.stringify(users.body)).not.toMatch(/argon2|passwordHash|password_hash/);
    });
  });

  describe('access tokens', () => {
    it('rejects a request with no token, a garbage token and a token for a deleted user', async () => {
      await request(t.http()).get('/v1/auth/me').expect(401);
      await request(t.http()).get('/v1/auth/me').set('Authorization', 'Bearer not.a.jwt').expect(401);

      const auth = await bearerFor(t, 'owner', ['Administrator']);
      await t.dataSource.query('DELETE FROM users');
      await request(t.http()).get('/v1/auth/me').set('Authorization', auth).expect(401);
    });

    it('stops working as soon as the user is deactivated', async () => {
      const auth = await bearerFor(t, 'owner', ['Administrator']);
      await request(t.http()).get('/v1/auth/me').set('Authorization', auth).expect(200);

      await t.dataSource.query('UPDATE users SET is_active = false');

      await request(t.http()).get('/v1/auth/me').set('Authorization', auth).expect(401);
    });

    it('returns the permission rules the UI builds its ability from', async () => {
      const auth = await bearerFor(t, 'viewer', ['Viewer']);

      const response = await request(t.http()).get('/v1/auth/me').set('Authorization', auth).expect(200);

      expect(response.body.user.username).toBe('viewer');
      expect(response.body.rules).toEqual(expect.arrayContaining([{ action: 'read', subject: 'Customer' }]));
      expect(response.body.rules).not.toEqual(expect.arrayContaining([expect.objectContaining({ action: 'create' })]));
    });
  });

  describe('refresh tokens', () => {
    it('rotates: the new pair works and the old refresh token is spent', async () => {
      await createUser(t, 'owner', ['Administrator']);
      const first = (await login(t, 'owner')).body;

      const second = await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200);

      expect(second.body.refreshToken).not.toBe(first.refreshToken);
      await request(t.http()).get('/v1/auth/me').set('Authorization', `Bearer ${second.body.accessToken as string}`).expect(200);
      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    });

    it('revokes the whole family when a spent token is presented again (theft detection)', async () => {
      await createUser(t, 'owner', ['Administrator']);
      const first = (await login(t, 'owner')).body;
      const second = (await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken })).body;

      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401); // replay
      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: second.refreshToken }).expect(401); // family is dead
    });

    it('rejects a tampered or malformed refresh token', async () => {
      await createUser(t, 'owner', ['Administrator']);
      const { refreshToken } = (await login(t, 'owner')).body;
      const [id] = (refreshToken as string).split('.');

      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: `${id}.wrong-secret` }).expect(401);
      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: 'garbage' }).expect(401);
    });

    it('logout revokes the refresh token', async () => {
      await createUser(t, 'owner', ['Administrator']);
      const { refreshToken } = (await login(t, 'owner')).body;

      await request(t.http()).post('/v1/auth/logout').send({ refreshToken }).expect(204);

      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken }).expect(401);
    });
  });

  describe('authorisation', () => {
    it('denies a route that declares no access rule, even to an administrator', async () => {
      const auth = await bearerFor(t, 'owner', ['Administrator']);

      const response = await request(t.http()).get('/v1/undeclared').set('Authorization', auth).expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
    });

    it('lets a viewer read but not change users', async () => {
      const auth = await bearerFor(t, 'viewer', ['Viewer']);

      // Viewer has no User permissions at all, so even listing is denied.
      await request(t.http()).get('/v1/users').set('Authorization', auth).expect(403);
      await request(t.http()).post('/v1/users').set('Authorization', auth).send({}).expect(403);
    });

    it('lets an administrator manage users', async () => {
      const auth = await bearerFor(t, 'owner', ['Administrator']);

      const response = await request(t.http()).get('/v1/users').set('Authorization', auth).expect(200);

      expect(response.body).toMatchObject({ total: 1, page: 1, pageSize: 25 });
    });
  });

  describe('user and role administration', () => {
    async function adminAuth(): Promise<string> {
      return bearerFor(t, 'owner', ['Administrator']);
    }
    async function roleIdOf(name: string): Promise<number> {
      const [row] = await t.dataSource.query('SELECT id FROM roles WHERE name = $1', [name]);
      return row.id;
    }

    it('creates a user who can then sign in with the given roles', async () => {
      const auth = await adminAuth();
      const viewerRole = await roleIdOf('Viewer');

      const created = await request(t.http())
        .post('/v1/users')
        .set('Authorization', auth)
        .send({ username: 'asha', name: 'Asha', password: TEST_PASSWORD, roleIds: [viewerRole] })
        .expect(201);

      expect(created.body).toMatchObject({ username: 'asha', isActive: true, roles: [{ name: 'Viewer' }] });
      expect((await login(t, 'asha')).status).toBe(200);
    });

    it('rejects a short password and a duplicate user name', async () => {
      const auth = await adminAuth();

      const weak = await request(t.http())
        .post('/v1/users')
        .set('Authorization', auth)
        .send({ username: 'asha', name: 'Asha', password: 'short', roleIds: [] })
        .expect(422);
      expect(weak.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'password' })]));

      await request(t.http())
        .post('/v1/users')
        .set('Authorization', auth)
        .send({ username: 'OWNER', name: 'Dup', password: TEST_PASSWORD, roleIds: [] })
        .expect(409);
    });

    it('signs a user out everywhere when their password is reset', async () => {
      const auth = await adminAuth();
      const viewer = await createUser(t, 'asha', ['Viewer']);
      const session = (await login(t, 'asha')).body;

      await request(t.http())
        .post(`/v1/users/${viewer.id}/password`)
        .set('Authorization', auth)
        .send({ password: 'a-brand-new-password-9' })
        .expect(204);

      await request(t.http()).get('/v1/auth/me').set('Authorization', `Bearer ${session.accessToken as string}`).expect(401);
      await request(t.http()).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken }).expect(401);
      expect((await login(t, 'asha')).status).toBe(401);
      expect((await login(t, 'asha', 'a-brand-new-password-9')).status).toBe(200);
    });

    it('applies a role change on the next request', async () => {
      const auth = await adminAuth();
      const viewer = await createUser(t, 'asha', ['Viewer']);
      const asha = `Bearer ${(await login(t, 'asha')).body.accessToken as string}`;
      await request(t.http()).get('/v1/users').set('Authorization', asha).expect(403);

      await request(t.http())
        .put(`/v1/users/${viewer.id}/roles`)
        .set('Authorization', auth)
        .send({ roleIds: [await roleIdOf('Administrator')] })
        .expect(200);

      await request(t.http()).get('/v1/users').set('Authorization', asha).expect(200);
    });

    it('will not let you deactivate yourself or remove the last administrator', async () => {
      const auth = await adminAuth();
      const [{ id }] = await t.dataSource.query(`SELECT id FROM users WHERE username = 'owner'`);

      const self = await request(t.http()).patch(`/v1/users/${id}`).set('Authorization', auth).send({ isActive: false }).expect(422);
      expect(self.body.code).toBe('CANNOT_DEACTIVATE_SELF');

      const last = await request(t.http())
        .put(`/v1/users/${id}/roles`)
        .set('Authorization', auth)
        .send({ roleIds: [await roleIdOf('Viewer')] })
        .expect(422);
      expect(last.body.code).toBe('LAST_ADMINISTRATOR');
    });

    it('lets an administrator build a custom role from the catalogue', async () => {
      const auth = await adminAuth();
      const catalogue = (await request(t.http()).get('/v1/permissions').set('Authorization', auth).expect(200)).body as Array<{
        id: number;
        action: string;
        subject: string;
      }>;
      const readCustomer = catalogue.find((p) => p.action === 'read' && p.subject === 'Customer')!;

      const role = await request(t.http())
        .post('/v1/roles')
        .set('Authorization', auth)
        .send({ name: 'Front desk', description: 'Customers only', permissionIds: [readCustomer.id] })
        .expect(201);

      expect(role.body).toMatchObject({ name: 'Front desk', isSystem: false, permissionIds: [readCustomer.id] });
    });

    it('never offers the manage-everything permission in the catalogue or lets it be granted', async () => {
      const auth = await adminAuth();
      const catalogue = (await request(t.http()).get('/v1/permissions').set('Authorization', auth).expect(200)).body as Array<{
        action: string;
        subject: string;
      }>;
      expect(catalogue.some((p) => p.action === 'manage')).toBe(false);

      const [{ id }] = await t.dataSource.query(`SELECT id FROM permissions WHERE action = 'manage' AND subject = 'all'`);
      const response = await request(t.http())
        .post('/v1/roles')
        .set('Authorization', auth)
        .send({ name: 'Sneaky', permissionIds: [id] })
        .expect(403);
      expect(response.body.code).toBe('SUPER_ROLE_RESERVED');
    });

    it('stops someone with role-management rights from granting permissions they lack', async () => {
      // A delegate who can create roles and read customers, but nothing else.
      const readCustomer = (await t.dataSource.query(`SELECT id FROM permissions WHERE action='read' AND subject='Customer'`))[0].id;
      const createRole = (await t.dataSource.query(`SELECT id FROM permissions WHERE action='create' AND subject='Role'`))[0].id;
      const [{ id: delegateRole }] = await t.dataSource.query(`INSERT INTO roles (name) VALUES ('Delegate') RETURNING id`);
      await t.dataSource.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2), ($1,$3)', [
        delegateRole,
        readCustomer,
        createRole,
      ]);
      const delegate = await bearerFor(t, 'delegate', ['Delegate']);
      const deleteCustomer = (await t.dataSource.query(`SELECT id FROM permissions WHERE action='delete' AND subject='Customer'`))[0].id;

      const response = await request(t.http())
        .post('/v1/roles')
        .set('Authorization', delegate)
        .send({ name: 'Escalated', permissionIds: [readCustomer, deleteCustomer] })
        .expect(403);

      expect(response.body.code).toBe('CANNOT_GRANT');
    });

    it('protects the built-in roles', async () => {
      const auth = await adminAuth();
      const viewer = await roleIdOf('Viewer');

      await request(t.http()).delete(`/v1/roles/${viewer}`).set('Authorization', auth).expect(422);
      await request(t.http()).put(`/v1/roles/${viewer}/permissions`).set('Authorization', auth).send({ permissionIds: [] }).expect(422);
    });
  });
});
