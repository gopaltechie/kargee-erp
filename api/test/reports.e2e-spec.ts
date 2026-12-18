import request from 'supertest';
import { todayIst } from '../src/common/fiscal-year.js';
import { type TestApp, bearerFor, createTestApp, resetDatabase } from './helpers.js';

describe('Reports and dashboard (e2e, real PostgreSQL)', () => {
  let t: TestApp;
  let admin: string;
  let companyId: number;
  let customerId: number;
  let otherCustomerId: number;
  let countId: number;
  let styleId: number;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const api = (method: 'get' | 'post', path: string, body?: object, auth = admin) => {
    const req = request(t.http())[method](path).set('Authorization', auth);
    return body ? req.send(body) : req;
  };

  beforeEach(async () => {
    await resetDatabase(t);
    admin = await bearerFor(t, 'owner', ['Administrator']);
    companyId = (await api('post', '/v1/companies', { name: 'Kargee Knits' })).body.id;
    customerId = (await api('post', '/v1/customers', { name: 'Sri Textiles' })).body.id;
    otherCustomerId = (await api('post', '/v1/customers', { name: 'Alpha Mills' })).body.id;
    countId = (await api('post', '/v1/lookups/count', { name: '30s' })).body.id;
    styleId = (await api('post', '/v1/lookups/style', { name: 'Single Jersey' })).body.id;
  });

  const grn = (lines: object[], over: object = {}, who = customerId) =>
    api('post', '/v1/grns', { companyId, customerId: who, grnDate: '2026-06-10', lines, ...over }).expect(201);
  const dc = (lines: object[], over: object = {}, who = customerId) =>
    api('post', '/v1/delivery-challans', { companyId, customerId: who, dcDate: '2026-06-12', lines, ...over }).expect(201);
  const invoice = async (weight: string, rate: string, who = customerId, over: object = {}) => {
    const challan = (await dc([{ lineType: 'fabric', weight }], {}, who)).body;
    return (
      await api('post', '/v1/invoices', {
        companyId,
        customerId: who,
        invoiceDate: '2026-06-15',
        lines: [{ dcId: challan.id, description: 'Fabric', weight, rate, per: 'Kgs' }],
        ...over,
      }).expect(201)
    ).body;
  };
  const pay = (invoiceId: number, amount: string, who = customerId) =>
    api('post', '/v1/receipts', {
      companyId,
      customerId: who,
      receiptDate: '2026-06-20',
      paymentMode: 'cash',
      lines: [{ invoiceId, receivedAmount: amount }],
    }).expect(201);

  describe('tally statement', () => {
    it('matches the worked example in the workflow document', async () => {
      await grn([
        { countId, netWt: '1500', dcWt: '1500' },
        { countId, netWt: '800', dcWt: '802.500', shortage: '2.500' },
      ]);
      await dc([
        { lineType: 'fabric', weight: '1180.250' },
        { lineType: 'fabric', weight: '720.500' },
        { lineType: 'yarn', weight: '40' },
        { lineType: 'sample', weight: '5' },
      ]);

      const report = (await api('get', `/v1/reports/tally?customerId=${customerId}`).expect(200)).body;

      expect(report.totals).toEqual({
        dcWeight: '2302.500',
        excess: '0.000',
        shortage: '2.500',
        receivedTotal: '2300.000',
        deliveredFabric: '1900.750',
        deliveredYarn: '40.000',
        deliveredTotal: '1940.750',
        difference: '359.250',
      });
      expect(report.received).toHaveLength(2);
      expect(report.delivered.fabric).toHaveLength(2);
      expect(report.delivered.yarn).toHaveLength(1);
      expect(JSON.stringify(report)).not.toContain('sample'); // sample lines are neither shown nor counted
    });

    it('adds excess, and shows a negative difference when more went out than came in', async () => {
      await grn([{ countId, netWt: '100', dcWt: '100', excess: '1.250' }]);
      await dc([{ lineType: 'fabric', weight: '150' }]);

      const { totals } = (await api('get', `/v1/reports/tally?customerId=${customerId}`).expect(200)).body;

      expect(totals).toMatchObject({ receivedTotal: '101.250', deliveredTotal: '150.000', difference: '-48.750' });
    });

    it('uses the customer’s own DC weight, never the measured net weight', async () => {
      await grn([{ countId, netWt: '999', dcWt: '1000' }]);

      const { totals } = (await api('get', `/v1/reports/tally?customerId=${customerId}`).expect(200)).body;

      expect(totals.receivedTotal).toBe('1000.000');
    });

    it('filters by customer, style and dates; the company only labels the report', async () => {
      await grn([{ countId, netWt: '100', dcWt: '100' }], { grnDate: '2026-05-01', styleId });
      await grn([{ countId, netWt: '200', dcWt: '200' }], { grnDate: '2026-06-01' });
      await grn([{ countId, netWt: '400', dcWt: '400' }], {}, otherCustomerId);

      const all = (await api('get', `/v1/reports/tally?customerId=${customerId}`).expect(200)).body;
      const range = (await api('get', `/v1/reports/tally?customerId=${customerId}&from=2026-05-15&to=2026-06-30`).expect(200)).body;
      const style = (await api('get', `/v1/reports/tally?customerId=${customerId}&styleId=${styleId}&companyId=${companyId}`).expect(200)).body;

      expect(all.totals.receivedTotal).toBe('300.000');
      expect(range.totals.receivedTotal).toBe('200.000');
      expect(style.totals.receivedTotal).toBe('100.000');
      expect(style.company).toMatchObject({ name: 'Kargee Knits' });
    });

    it('needs a customer, and the customer must exist', async () => {
      await api('get', '/v1/reports/tally').expect(422);
      await api('get', '/v1/reports/tally?customerId=9999').expect(404);
    });
  });

  describe('customer outstanding', () => {
    it('lists live invoices with a balance, per customer, with totals', async () => {
      const a1 = await invoice('100', '100'); // 10,000.00
      const a2 = await invoice('50', '100'); // 5,000.00
      await invoice('10', '100', otherCustomerId); // 1,000.00
      const settled = await invoice('20', '100');
      await pay(settled.id, '2000');
      await pay(a1.id, '4000.50');
      const cancelled = await invoice('30', '100');
      await api('post', `/v1/invoices/${cancelled.id}/cancel`).expect(200);

      const report = (await api('get', '/v1/reports/outstanding').expect(200)).body;

      expect(report.customers.map((c: { customer: string }) => c.customer)).toEqual(['Alpha Mills', 'Sri Textiles']);
      const sri = report.customers[1];
      expect(sri).toMatchObject({ invoiceCount: 2, totalBalance: '10999.50' });
      expect(sri.invoices.map((i: { invoiceId: number; balance: string }) => [i.invoiceId, i.balance])).toEqual([
        [a1.id, '5999.50'],
        [a2.id, '5000.00'],
      ]);
      expect(report).toMatchObject({ invoiceCount: 3, grandTotal: '11999.50' });
    });

    it('filters by customer and by invoice date', async () => {
      await invoice('100', '100');
      await invoice('10', '100', otherCustomerId);
      await invoice('5', '100', customerId, { invoiceDate: '2026-08-01' });

      const one = (await api('get', `/v1/reports/outstanding?customerId=${otherCustomerId}`).expect(200)).body;
      const dated = (await api('get', '/v1/reports/outstanding?from=2026-07-01').expect(200)).body;

      expect(one).toMatchObject({ invoiceCount: 1, grandTotal: '1000.00' });
      expect(dated).toMatchObject({ invoiceCount: 1, grandTotal: '500.00' });
    });

    it('is empty, not an error, when nothing is owed', async () => {
      expect((await api('get', '/v1/reports/outstanding').expect(200)).body).toEqual({
        filters: { customerId: null, from: null, to: null },
        customers: [],
        invoiceCount: 0,
        grandTotal: '0.00',
      });
    });
  });

  describe('dashboard', () => {
    it('counts the period, leaves out cancelled documents, and does not date-limit outstanding or un-billed', async () => {
      const first = await invoice('100', '100'); // 10,000 on 2026-06-15
      await invoice('50', '100', customerId, { invoiceDate: '2026-02-01' }); // outside the period, still outstanding
      const cancelled = await invoice('30', '100'); // 3,000
      await api('post', `/v1/invoices/${cancelled.id}/cancel`).expect(200);
      await pay(first.id, '2500');
      const refunded = (await pay(first.id, '100')).body;
      await api('post', `/v1/receipts/${refunded.id}/cancel`).expect(200);
      await grn([{ countId, netWt: '10', dcWt: '10' }]);
      await dc([{ lineType: 'fabric', weight: '5' }]); // un-billed

      const board = (await api('get', '/v1/dashboard?from=2026-06-01&to=2026-06-30').expect(200)).body;

      expect(board).toMatchObject({
        period: { from: '2026-06-01', to: '2026-06-30' },
        invoices: 1, // the cancelled one is not counted
        receipts: 1, // the cancelled receipt is not counted
        grns: 1,
        challans: 4, // three used by the invoices, one un-billed
        salesTotal: '10000.00',
        outstandingTotal: '12500.00', // 7,500 + 5,000, all dates
        unbilledChallans: 2, // the spare one, and the challan of the cancelled invoice that was released
      });
    });

    it('defaults to this fiscal year up to today', async () => {
      const board = (await api('get', '/v1/dashboard').expect(200)).body;

      const today = todayIst();
      const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0);
      expect(board.period).toEqual({ from: `${year}-04-01`, to: today });
    });

    it('limits everything to one company when asked', async () => {
      const second = (await api('post', '/v1/companies', { name: 'Second Co' })).body.id;
      await invoice('100', '100');

      const board = (await api('get', `/v1/dashboard?companyId=${second}&from=2026-01-01&to=2026-12-31`).expect(200)).body;

      expect(board).toMatchObject({ invoices: 0, salesTotal: '0.00', outstandingTotal: '0.00', unbilledChallans: 0 });
    });
  });

  it('is permission-gated: each report has its own read permission', async () => {
    const [{ id: roleId }] = await t.dataSource.query(`INSERT INTO roles (name) VALUES ('Dashboard only') RETURNING id`);
    await t.dataSource.query(
      `INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE subject = 'Dashboard'`,
      [roleId],
    );
    const limited = await bearerFor(t, 'limited', ['Dashboard only']);

    await api('get', '/v1/dashboard', undefined, limited).expect(200);
    await api('get', `/v1/reports/tally?customerId=${customerId}`, undefined, limited).expect(403);
    await api('get', '/v1/reports/outstanding', undefined, limited).expect(403);
    await request(t.http()).get('/v1/dashboard').expect(401);
  });
});
