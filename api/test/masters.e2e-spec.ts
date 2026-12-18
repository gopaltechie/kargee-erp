import request from 'supertest';
import { type TestApp, bearerFor, createTestApp, resetDatabase } from './helpers.js';

describe('Masters and lookups (e2e, real PostgreSQL)', () => {
  let t: TestApp;
  let admin: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t);
    admin = await bearerFor(t, 'owner', ['Administrator']);
  });

  const post = (path: string, body: object, auth = admin) => request(t.http()).post(path).set('Authorization', auth).send(body);
  const put = (path: string, body: object) => request(t.http()).put(path).set('Authorization', admin).send(body);
  const get = (path: string, auth = admin) => request(t.http()).get(path).set('Authorization', auth);

  describe('customers', () => {
    it('creates, reads, updates and deletes a customer with contacts', async () => {
      const created = await post('/v1/customers', {
        name: '  Sri Textiles ',
        city: 'Tiruppur',
        pincode: '641601',
        gstin: '33AAAAA0000A1Z5',
        email: 'accounts@sri.example',
        contacts: [{ name: 'Ravi', mobile: '9876543210', designation: 'Manager' }],
      }).expect(201);

      expect(created.body).toMatchObject({ name: 'Sri Textiles', city: 'Tiruppur', active: true });
      expect(created.body.contacts).toEqual([expect.objectContaining({ name: 'Ravi', designation: 'Manager' })]);

      const id = created.body.id as number;
      const updated = await put(`/v1/customers/${id}`, { name: 'Sri Textiles', city: 'Erode', contacts: [] }).expect(200);
      expect(updated.body).toMatchObject({ city: 'Erode', contacts: [] });

      await request(t.http()).delete(`/v1/customers/${id}`).set('Authorization', admin).expect(204);
      await get(`/v1/customers/${id}`).expect(404);
    });

    it('treats empty form boxes as not provided', async () => {
      const created = await post('/v1/customers', { name: 'Blank Fields', city: '', gstin: '', email: '', pincode: '' }).expect(201);

      expect(created.body).toMatchObject({ city: null, gstin: null, email: null, pincode: null });
    });

    it('refuses a duplicate name ignoring case and spacing', async () => {
      await post('/v1/customers', { name: 'Sri Textiles' }).expect(201);

      const duplicate = await post('/v1/customers', { name: '  SRI   textiles'.replace(/\s+/g, ' ') }).expect(409);

      expect(duplicate.body.code).toBe('CUSTOMER_NAME_TAKEN');
    });

    it('validates GSTIN, pincode, email and contact names', async () => {
      const response = await post('/v1/customers', {
        name: 'X',
        gstin: 'NOTAGSTIN',
        pincode: '12',
        email: 'nope',
        contacts: [{ name: '' }],
      }).expect(422);

      const fields = (response.body.errors as Array<{ field: string }>).map((error) => error.field);
      expect(fields).toEqual(expect.arrayContaining(['gstin', 'pincode', 'email', 'contacts.0.name']));
    });

    it('searches and pages', async () => {
      for (const name of ['Alpha Knits', 'Beta Knits', 'Gamma Fabrics']) await post('/v1/customers', { name }).expect(201);

      const found = await get('/v1/customers?q=knits&pageSize=1&page=2').expect(200);

      expect(found.body).toMatchObject({ total: 2, page: 2, pageSize: 1 });
      expect(found.body.items.map((item: { name: string }) => item.name)).toEqual(['Beta Knits']);
    });

    it('treats % and _ in a search literally', async () => {
      await post('/v1/customers', { name: '100% Cotton' }).expect(201);
      await post('/v1/customers', { name: 'Plain' }).expect(201);

      const found = await get('/v1/customers?q=%25').expect(200);

      expect(found.body.items.map((item: { name: string }) => item.name)).toEqual(['100% Cotton']);
    });

    it('will not delete a customer that a document uses', async () => {
      const customer = (await post('/v1/customers', { name: 'Used Customer' })).body;
      const company = (await post('/v1/companies', { name: 'Kargee Knits' })).body;
      await t.dataSource.query(
        `INSERT INTO quotes (company_id, customer_id, number, quote_date) VALUES ($1, $2, 'Q-1', '2026-06-01')`,
        [company.id, customer.id],
      );

      const response = await request(t.http()).delete(`/v1/customers/${customer.id}`).set('Authorization', admin).expect(409);

      expect(response.body.detail).toBe('This customer is used in documents and cannot be deleted');
      await get(`/v1/customers/${customer.id}`).expect(200);
    });

    it('enforces permissions: a viewer may read but not change', async () => {
      await post('/v1/customers', { name: 'Seen' }).expect(201);
      const viewer = await bearerFor(t, 'viewer', ['Viewer']);

      await get('/v1/customers', viewer).expect(200);
      await post('/v1/customers', { name: 'Not allowed' }, viewer).expect(403);
      await request(t.http()).delete('/v1/customers/1').set('Authorization', viewer).expect(403);
    });

    it('requires sign-in', async () => {
      await request(t.http()).get('/v1/customers').expect(401);
    });
  });

  describe('companies', () => {
    it('validates PAN, IFSC and GSTIN, and keeps names unique', async () => {
      const bad = await post('/v1/companies', { name: 'Kargee', pan: 'abc', ifscCode: 'XX', gstin: '123' }).expect(422);
      const fields = (bad.body.errors as Array<{ field: string }>).map((error) => error.field);
      expect(fields).toEqual(expect.arrayContaining(['pan', 'ifscCode', 'gstin']));

      const ok = await post('/v1/companies', {
        name: 'KARGEE KNITS',
        pan: 'ABCDE1234F',
        ifscCode: 'HDFC0001234',
        gstin: '33ABCDE1234F1Z5',
        bankName: 'HDFC',
        accountNo: '501000123456',
      }).expect(201);
      expect(ok.body).toMatchObject({ name: 'KARGEE KNITS', pan: 'ABCDE1234F', bankName: 'HDFC' });

      await post('/v1/companies', { name: 'kargee knits' }).expect(409);
    });
  });

  describe('machines', () => {
    it('allows repeated names and an optional service date', async () => {
      await post('/v1/machines', { name: 'Mayer 1', make: 'Mayer' }).expect(201);
      const second = await post('/v1/machines', { name: 'Mayer 1', serviceDate: '2026-05-01' }).expect(201);

      expect(second.body.serviceDate).toBe('2026-05-01');
      await post('/v1/machines', { name: 'Bad date', serviceDate: '01/05/2026' }).expect(422);
    });
  });

  describe('suppliers', () => {
    it('saves several bank accounts and replaces them on update', async () => {
      const created = await post('/v1/suppliers', {
        name: 'Yarn Mills',
        bankAccounts: [{ bankName: 'SBI', accountNo: '1' }, { bankName: 'ICICI', accountNo: '2', ifscCode: 'ICIC0000001' }],
      }).expect(201);
      expect(created.body.bankAccounts).toHaveLength(2);

      const updated = await put(`/v1/suppliers/${created.body.id}`, { name: 'Yarn Mills', bankAccounts: [] }).expect(200);
      expect(updated.body.bankAccounts).toEqual([]);
    });
  });

  describe('lookups (dropdowns)', () => {
    it('adds an option inline and never duplicates it', async () => {
      const first = await post('/v1/lookups/style', { name: 'Single Jersey' }).expect(201);
      const again = await post('/v1/lookups/style', { name: '  single   JERSEY ' }).expect(200);

      expect(again.body).toEqual(first.body);
      const list = await get('/v1/lookups/style').expect(200);
      expect(list.body).toEqual([{ id: first.body.id, name: 'Single Jersey' }]);
    });

    it('keeps the lists apart and filters by text', async () => {
      await post('/v1/lookups/count', { name: '30s' }).expect(201);
      await post('/v1/lookups/count', { name: '40s' }).expect(201);
      await post('/v1/lookups/gsm', { name: '30s' }).expect(201);

      const counts = await get('/v1/lookups/count?q=40').expect(200);
      expect(counts.body.map((option: { name: string }) => option.name)).toEqual(['40s']);
      expect((await get('/v1/lookups/gsm')).body).toHaveLength(1);
    });

    it('rejects an unknown list and an empty name', async () => {
      await get('/v1/lookups/colour').expect(404);
      await post('/v1/lookups/style', { name: '   ' }).expect(422);
    });
  });
});
