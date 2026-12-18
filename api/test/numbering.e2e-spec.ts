import request from 'supertest';
import { DataSource } from 'typeorm';
import { fiscalYearOf, todayIst } from '../src/common/fiscal-year.js';
import { NumberingService } from '../src/numbering/numbering.service.js';
import { type TestApp, bearerFor, createTestApp, resetDatabase } from './helpers.js';

describe('Document numbering (e2e, real PostgreSQL)', () => {
  let t: TestApp;
  let numbering: NumberingService;
  let admin: string;
  let companyId: number;
  let customerId: number;

  beforeAll(async () => {
    t = await createTestApp();
    numbering = t.app.get(NumberingService);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t);
    admin = await bearerFor(t, 'owner', ['Administrator']);
    [{ id: companyId }] = await t.dataSource.query(`INSERT INTO companies (name) VALUES ('Kargee Knits') RETURNING id`);
    [{ id: customerId }] = await t.dataSource.query(`INSERT INTO customers (name) VALUES ('Sri Textiles') RETURNING id`);
  });

  const allocate = (docType: Parameters<NumberingService['allocate']>[2], date: string) =>
    t.dataSource.transaction((manager) => numbering.allocate(manager, companyId, docType, date));
  const put = (docType: string, body: object) =>
    request(t.http()).put(`/v1/numbering/${docType}`).set('Authorization', admin).send({ companyId, ...body });
  const reset = (docType: string, body: object) =>
    request(t.http()).post(`/v1/numbering/${docType}/reset`).set('Authorization', admin).send({ companyId, ...body });

  async function saveQuote(number: string, date: string): Promise<void> {
    await t.dataSource.query(`INSERT INTO quotes (company_id, customer_id, number, quote_date) VALUES ($1,$2,$3,$4)`, [
      companyId,
      customerId,
      number,
      date,
    ]);
  }

  it('lists a series for every document type with a live preview', async () => {
    const response = await request(t.http()).get(`/v1/numbering?companyId=${companyId}`).set('Authorization', admin).expect(200);

    expect(response.body).toHaveLength(8);
    const invoice = response.body.find((series: { docType: string }) => series.docType === 'invoice');
    const fy = fiscalYearOf(todayIst());
    expect(invoice).toMatchObject({ prefix: 'INV-{FY}-', digits: 3, restartYearly: true, nextValue: 1, fiscalYear: fy });
    expect(invoice.preview).toMatch(/^INV-\d{2}-\d{2}-001$/);
  });

  it('allocates consecutive numbers', async () => {
    expect(await allocate('quote', '2026-06-01')).toBe('QT-001');
    expect(await allocate('quote', '2026-06-02')).toBe('QT-002');
  });

  it('gives every concurrent save its own number, with no duplicates', async () => {
    const numbers = await Promise.all(Array.from({ length: 12 }, () => allocate('quote', '2026-06-01')));

    expect(new Set(numbers).size).toBe(12);
    expect([...numbers].sort()).toEqual(Array.from({ length: 12 }, (_, i) => `QT-${String(i + 1).padStart(3, '0')}`));
  });

  it('does not use up a number when the save fails', async () => {
    await expect(
      t.dataSource.transaction(async (manager) => {
        await numbering.allocate(manager, companyId, 'quote', '2026-06-01');
        throw new Error('the document failed to save');
      }),
    ).rejects.toThrow('failed to save');

    expect(await allocate('quote', '2026-06-01')).toBe('QT-001');
  });

  it('skips a number that is already used instead of duplicating it', async () => {
    await saveQuote('QT-001', '2026-06-01');
    await saveQuote('QT-002', '2026-06-01');

    expect(await allocate('quote', '2026-06-01')).toBe('QT-003');
  });

  it('restarts every fiscal year when asked to, and keeps counting when not', async () => {
    expect(await allocate('invoice', '2026-06-01')).toBe('INV-26-27-001');
    expect(await allocate('invoice', '2026-06-02')).toBe('INV-26-27-002');
    expect(await allocate('invoice', '2027-04-01')).toBe('INV-27-28-001'); // new fiscal year
    expect(await allocate('invoice', '2027-03-31')).toBe('INV-26-27-003'); // back-dated into the old one

    expect(await allocate('quote', '2026-06-01')).toBe('QT-001');
    expect(await allocate('quote', '2027-06-01')).toBe('QT-002'); // restart is off for quotes
  });

  describe('settings', () => {
    it('lets the user define prefix, suffix and digits, and changes only later numbers', async () => {
      await saveQuote(await allocate('quote', '2026-06-01'), '2026-06-01');

      const updated = await put('quote', { prefix: 'KQ/', suffix: '/KNT', digits: 4, restartYearly: false, startValue: 1 }).expect(200);

      expect(updated.body).toMatchObject({ prefix: 'KQ/', suffix: '/KNT', digits: 4, nextValue: 2 });
      expect(updated.body.preview).toBe('KQ/0002/KNT');
      expect(await allocate('quote', '2026-06-02')).toBe('KQ/0002/KNT');
      const [{ number }] = await t.dataSource.query(`SELECT number FROM quotes`);
      expect(number).toBe('QT-001'); // existing documents are never renumbered
    });

    it('refuses an invoice format that breaks the GST standard', async () => {
      const tooLong = await put('invoice', { prefix: 'KARGEE-{FY4}-', suffix: '', digits: 4, restartYearly: true, startValue: 1 }).expect(422);
      expect(tooLong.body.code).toBe('INVALID_INVOICE_NUMBER_FORMAT');
      expect(tooLong.body.detail).toMatch(/limit is 16/);

      await put('invoice', { prefix: 'INV#', suffix: '', digits: 3, restartYearly: true, startValue: 1 }).expect(422);
      await put('invoice', { prefix: 'KRG-{FY}-', suffix: '', digits: 3, restartYearly: true, startValue: 1 }).expect(200);
    });

    it('applies the 16-character limit to invoices only', async () => {
      await put('quote', { prefix: 'A-VERY-LONG-PREFIX-{FY4}-', suffix: '', digits: 4, restartYearly: false, startValue: 1 }).expect(200);
    });

    it('validates the fields', async () => {
      const response = await put('quote', { prefix: 'x', suffix: '', digits: 12, restartYearly: false, startValue: 0 }).expect(422);

      const fields = (response.body.errors as Array<{ field: string }>).map((error) => error.field);
      expect(fields).toEqual(expect.arrayContaining(['digits', 'startValue']));
    });

    it('rejects an unknown document type and an unknown company', async () => {
      await put('credit-note', { prefix: '', suffix: '', digits: 3, restartYearly: false, startValue: 1 }).expect(404);
      await request(t.http()).get('/v1/numbering?companyId=9999').set('Authorization', admin).expect(404);
    });
  });

  describe('reset', () => {
    it('sets the next number and records who did it and why', async () => {
      await allocate('receipt', '2026-06-01');

      const response = await reset('receipt', { nextNumber: 500, reason: 'Continue the old book' }).expect(200);

      expect(response.body).toMatchObject({ nextValue: 500, effectiveNextValue: 500, skippedUsed: 0, preview: 'RC-500' });
      expect(await allocate('receipt', '2026-06-02')).toBe('RC-500');

      const log = await request(t.http()).get(`/v1/numbering/log?companyId=${companyId}`).set('Authorization', admin).expect(200);
      expect(log.body[0]).toMatchObject({
        docType: 'receipt',
        action: 'reset',
        reason: 'Continue the old book',
        changedBy: 'owner',
        oldValues: { nextValue: 2 },
        newValues: { nextValue: 500 },
      });
    });

    it('warns when the chosen number is taken and skips to the next free one', async () => {
      for (const n of [1, 2, 3]) await saveQuote(`QT-00${n}`, '2026-06-01');

      const response = await reset('quote', { nextNumber: 1 }).expect(200);

      expect(response.body).toMatchObject({ nextValue: 1, effectiveNextValue: 4, skippedUsed: 3, preview: 'QT-004' });
      expect(await allocate('quote', '2026-06-01')).toBe('QT-004');
    });

    it('resets one chosen fiscal year when the series restarts yearly', async () => {
      await allocate('invoice', '2026-06-01');

      await reset('invoice', { nextNumber: 50, fiscalYear: 2027 }).expect(200);

      expect(await allocate('invoice', '2027-05-01')).toBe('INV-27-28-050');
      expect(await allocate('invoice', '2026-07-01')).toBe('INV-26-27-002'); // other years untouched
    });

    it('needs its own permission, separate from editing the settings', async () => {
      const editor = await (async () => {
        const [{ id: roleId }] = await t.dataSource.query(`INSERT INTO roles (name) VALUES ('Numbering editor') RETURNING id`);
        await t.dataSource.query(
          `INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE subject = 'Numbering' AND action IN ('read', 'update')`,
          [roleId],
        );
        return bearerFor(t, 'editor', ['Numbering editor']);
      })();

      await request(t.http())
        .put('/v1/numbering/quote')
        .set('Authorization', editor)
        .send({ companyId, prefix: 'Q-', suffix: '', digits: 3, restartYearly: false, startValue: 1 })
        .expect(200);
      await request(t.http()).post('/v1/numbering/quote/reset').set('Authorization', editor).send({ companyId, nextNumber: 1 }).expect(403);
    });
  });

  it('is backed by a unique key per company, fiscal year and number', async () => {
    await saveQuote('QT-001', '2026-06-01');

    await expect(saveQuote('QT-001', '2026-07-01')).rejects.toThrow(/duplicate key/);
    await saveQuote('QT-001', '2027-06-01'); // a different fiscal year may reuse the number
    expect(t.dataSource).toBeInstanceOf(DataSource);
  });
});
