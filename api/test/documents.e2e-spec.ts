import request from 'supertest';
import { type TestApp, bearerFor, createTestApp, resetDatabase } from './helpers.js';

describe('Documents: quote to receipt (e2e, real PostgreSQL)', () => {
  let t: TestApp;
  let admin: string;
  let companyId: number;
  let customerId: number;
  let otherCustomerId: number;
  const opt: Record<string, number> = {};

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const api = (method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object, auth = admin) => {
    const req = request(t.http())[method](path).set('Authorization', auth);
    return body ? req.send(body) : req;
  };

  beforeEach(async () => {
    await resetDatabase(t);
    admin = await bearerFor(t, 'owner', ['Administrator']);
    companyId = (await api('post', '/v1/companies', { name: 'Kargee Knits' })).body.id;
    customerId = (await api('post', '/v1/customers', { name: 'Sri Textiles' })).body.id;
    otherCustomerId = (await api('post', '/v1/customers', { name: 'Other Mills' })).body.id;
    for (const [kind, name] of [
      ['style', 'Single Jersey'],
      ['count', '30s'],
      ['color', 'Navy'],
      ['dia', '30'],
      ['gsm', '180'],
      ['hsn', '6006'],
      ['particulars', 'Fabric roll'],
      ['prepared_by', 'Ravi'],
    ] as const) {
      opt[kind] = (await api('post', `/v1/lookups/${kind}`, { name })).body.id;
    }
  });

  const quoteBody = (over: object = {}) => ({
    companyId,
    customerId,
    quoteDate: '2026-06-01',
    approver: 'Mr Kumar',
    lines: [
      { styleId: opt.style, countId: opt.count, weight: '1000', rate: '240' },
      { styleId: opt.style, countId: opt.count, isSample: true, weight: '50', rate: '300' },
    ],
    ...over,
  });
  const contractBody = (over: object = {}) => ({
    companyId,
    customerId,
    supplyDate: '2026-06-05',
    lines: [{ styleId: opt.style, countId: opt.count, weight: '2000', rate: '245', finalRate: '245' }],
    ...over,
  });
  const grnBody = (over: object = {}) => ({
    companyId,
    customerId,
    grnDate: '2026-06-10',
    lines: [{ countId: opt.count, colorId: opt.color, netWt: '1500', dcWt: '1498' }, { countId: opt.count, netWt: '800' }],
    ...over,
  });
  const dcBody = (over: object = {}) => ({
    companyId,
    customerId,
    dcDate: '2026-06-12',
    preparedById: opt.prepared_by,
    lines: [
      { lineType: 'fabric', particularsId: opt.particulars, countId: opt.count, rolls: 62, weight: '1180.250' },
      { lineType: 'fabric', particularsId: opt.particulars, rolls: 38, weight: '720.500' },
      { lineType: 'yarn', weight: '10' },
    ],
    ...over,
  });
  const invoiceBody = (dcId: number, over: object = {}) => ({
    companyId,
    customerId,
    invoiceDate: '2026-06-15',
    cgstPercent: '2.5',
    sgstPercent: '2.5',
    lines: [
      { dcId, description: 'Fabric roll', hsnId: opt.hsn, weight: '1180.250', rate: '245', per: 'Kgs' },
      { dcId, description: 'Fabric roll', hsnId: opt.hsn, weight: '720.500', rate: '260', per: 'Kgs' },
    ],
    ...over,
  });
  const receiptBody = (invoiceId: number, received: string, over: object = {}) => ({
    companyId,
    customerId,
    receiptDate: '2026-06-20',
    paymentMode: 'cash',
    lines: [{ invoiceId, receivedAmount: received }],
    ...over,
  });

  async function makeInvoice(over: object = {}) {
    const dc = (await api('post', '/v1/delivery-challans', dcBody()).expect(201)).body;
    const invoice = (await api('post', '/v1/invoices', invoiceBody(dc.id, over)).expect(201)).body;
    return { dc, invoice };
  }

  it('walks the whole chain and every number matches the workflow document', async () => {
    const quote = (await api('post', '/v1/quotes', quoteBody()).expect(201)).body;
    expect(quote).toMatchObject({ number: 'QT-001', totalWeight: '1000.000', customer: 'Sri Textiles' });
    expect(quote.lines).toHaveLength(2); // the sample line is kept but never counted

    const prefill = (await api('get', `/v1/contracts/prefill?ids=${quote.id}`).expect(200)).body;
    expect(prefill.lines.map((l: { isSample: boolean }) => l.isSample)).toEqual([false, true]);

    const contract = (await api('post', '/v1/contracts', contractBody({ quoteIds: [quote.id] })).expect(201)).body;
    expect(contract).toMatchObject({ number: 'CT-001', totalWeight: '2000.000' });
    expect(contract.quotes).toEqual([{ id: quote.id, number: 'QT-001' }]);

    const grnPrefill = (await api('get', `/v1/grns/prefill?ids=${contract.id}`).expect(200)).body;
    expect(grnPrefill.lines).toEqual([{ countId: opt.count, count: '30s' }]);
    const grn = (await api('post', '/v1/grns', grnBody({ contractIds: [contract.id] })).expect(201)).body;
    expect(grn).toMatchObject({ number: 'GRN-26-27-001', totalWeight: '2300.000' });

    const dcPrefill = (await api('get', `/v1/delivery-challans/prefill?ids=${grn.id}`).expect(200)).body;
    expect(dcPrefill.lines).toHaveLength(2);
    const dc = (await api('post', '/v1/delivery-challans', dcBody({ grnIds: [grn.id], contractIds: [contract.id] })).expect(201)).body;
    expect(dc).toMatchObject({ number: 'DC-26-27-001', totalRolls: 100, totalWeight: '1910.750', billed: false });

    const invPrefill = (await api('get', `/v1/invoices/prefill?ids=${dc.id}`).expect(200)).body;
    expect(invPrefill.lines.map((l: { weight: string }) => l.weight)).toEqual(['1180.250', '720.500']); // yarn is not billable
    expect(invPrefill.lines[0]).toMatchObject({ hsn: '6006', per: 'Kgs', dcNumber: 'DC-26-27-001' });

    const invoice = (await api('post', '/v1/invoices', invoiceBody(dc.id)).expect(201)).body;
    expect(invoice).toMatchObject({
      number: 'INV-26-27-001',
      totalWeight: '1900.750',
      totalAmount: '476491.25',
      cgstAmount: '11912.28',
      sgstAmount: '11912.28',
      totalTaxAmount: '23824.56',
      roundedOff: '0.19',
      netAmount: '500316.00',
      outstanding: '500316.00',
      status: 'pending',
    });
    expect(invoice.lines.map((l: { amount: string }) => l.amount)).toEqual(['289161.25', '187330.00']);
    expect((await api('get', `/v1/delivery-challans/${dc.id}`)).body).toMatchObject({ billed: true });

    // A part payment, then the rest with debit charges.
    const rc1 = (await api('post', '/v1/receipts', receiptBody(invoice.id, '300000', { paymentMode: 'cheque', chequeNo: '123456', chequeDate: '2026-06-18', bank: 'HDFC' })).expect(201)).body;
    expect(rc1).toMatchObject({ number: 'RC-001', receivedAmount: '300000.00', totalAmount: '300000.00', status: 'active' });
    expect((await api('get', `/v1/invoices/${invoice.id}`)).body).toMatchObject({ outstanding: '200316.00', status: 'pending' });

    const rc2 = await api('post', '/v1/receipts', receiptBody(invoice.id, '199000', { lines: [{ invoiceId: invoice.id, receivedAmount: '199000', debitCharges: '1316' }] })).expect(201);
    expect(rc2.body).toMatchObject({ receivedAmount: '199000.00', debitAmount: '1316.00', totalAmount: '200316.00' });
    expect((await api('get', `/v1/invoices/${invoice.id}`)).body).toMatchObject({ outstanding: '0.00', status: 'paid' });
  });

  describe('numbers', () => {
    it('does not use up a number when a save is refused', async () => {
      await api('post', '/v1/quotes', quoteBody({ lines: [] })).expect(422);
      await api('post', '/v1/quotes', quoteBody({ customerId: 99999 })).expect(422);

      expect((await api('post', '/v1/quotes', quoteBody()).expect(201)).body.number).toBe('QT-001');
    });

    it('restarts invoice numbers in a new fiscal year and keeps the number on edit', async () => {
      const dc = (await api('post', '/v1/delivery-challans', dcBody()).expect(201)).body;
      const first = (await api('post', '/v1/invoices', invoiceBody(dc.id)).expect(201)).body;
      const next = (await api('post', '/v1/invoices', invoiceBody(dc.id, { invoiceDate: '2027-04-02' })).expect(201)).body;

      expect(first.number).toBe('INV-26-27-001');
      expect(next.number).toBe('INV-27-28-001');
      const edited = (await api('put', `/v1/invoices/${first.id}`, invoiceBody(dc.id, { invoiceDate: '2026-06-16' })).expect(200)).body;
      expect(edited.number).toBe('INV-26-27-001');
    });

    it('refuses to change the company of a saved document', async () => {
      const other = (await api('post', '/v1/companies', { name: 'Second Co' })).body.id;
      const quote = (await api('post', '/v1/quotes', quoteBody()).expect(201)).body;

      const response = await api('put', `/v1/quotes/${quote.id}`, quoteBody({ companyId: other })).expect(422);
      expect(response.body.code).toBe('COMPANY_LOCKED');
    });
  });

  describe('quotes and contracts', () => {
    it('keeps no weight or rate on a sample line and leaves it out of the total', async () => {
      const quote = (await api('post', '/v1/quotes', quoteBody()).expect(201)).body;

      expect(quote.lines[1]).toMatchObject({ isSample: true, weight: null, rate: null });
      expect(quote.totalWeight).toBe('1000.000');
    });

    it('allows a line with only a style', async () => {
      const quote = (await api('post', '/v1/quotes', quoteBody({ lines: [{ styleId: opt.style }] })).expect(201)).body;

      expect(quote.lines[0]).toMatchObject({ weight: null, rate: null });
      expect(quote.totalWeight).toBe('0.000');
    });

    it('validates lines per field', async () => {
      const tooManyPlaces = await api('post', '/v1/quotes', quoteBody({ lines: [{ styleId: opt.style, weight: '1.2345' }] })).expect(422);
      expect(tooManyPlaces.body.errors[0].field).toBe('lines.0.weight');

      const zero = await api('post', '/v1/quotes', quoteBody({ lines: [{ styleId: opt.style, weight: '0' }] })).expect(422);
      expect(zero.body.errors).toEqual([{ field: 'lines.0.weight', message: 'must be greater than zero' }]);

      const wrongList = await api('post', '/v1/quotes', quoteBody({ lines: [{ styleId: opt.count }] })).expect(422);
      expect(wrongList.body.errors[0].field).toBe('lines.0.styleId');
    });

    it('refuses an end date before the start date', async () => {
      const response = await api('post', '/v1/contracts', contractBody({ startDate: '2026-07-01', endDate: '2026-06-01' })).expect(422);

      expect(response.body.errors).toEqual([{ field: 'endDate', message: 'must not be before the start date' }]);
    });

    it('refuses a linked quote that belongs to another customer', async () => {
      const quote = (await api('post', '/v1/quotes', quoteBody({ customerId: otherCustomerId })).expect(201)).body;

      const response = await api('post', '/v1/contracts', contractBody({ quoteIds: [quote.id] })).expect(422);
      expect(response.body.code).toBe('LINKED_DOCUMENT_INVALID');
    });

    it('cannot delete a document a later one uses, and says which', async () => {
      const quote = (await api('post', '/v1/quotes', quoteBody()).expect(201)).body;
      const contract = (await api('post', '/v1/contracts', contractBody({ quoteIds: [quote.id] })).expect(201)).body;

      expect((await api('delete', `/v1/quotes/${quote.id}`).expect(409)).body.detail).toBe('This document is used by a contract and cannot be deleted');

      const grn = (await api('post', '/v1/grns', grnBody({ contractIds: [contract.id] })).expect(201)).body;
      expect((await api('delete', `/v1/contracts/${contract.id}`).expect(409)).body.detail).toBe('This document is used by a GRN and cannot be deleted');

      await api('delete', `/v1/grns/${grn.id}`).expect(204);
      await api('delete', `/v1/contracts/${contract.id}`).expect(204);
      await api('delete', `/v1/quotes/${quote.id}`).expect(204);
    });
  });

  describe('GRNs and challans', () => {
    it('refuses a line with both excess and shortage, or no net weight', async () => {
      const response = await api('post', '/v1/grns', grnBody({
        lines: [{ countId: opt.count, netWt: '100', excess: '1', shortage: '2' }, { countId: opt.count, netWt: '0' }],
      })).expect(422);

      const fields = (response.body.errors as Array<{ field: string }>).map((e) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['lines.0.shortage', 'lines.1.netWt']));
    });

    it('rejects a dropdown id from the wrong list', async () => {
      const response = await api('post', '/v1/grns', grnBody({ lines: [{ countId: opt.style, netWt: '100' }] })).expect(422);

      expect(response.body.errors[0].field).toBe('lines.0.countId');
    });

    it('requires a positive weight and a valid type on every challan line', async () => {
      await api('post', '/v1/delivery-challans', dcBody({ lines: [{ lineType: 'fabric', weight: '0' }] })).expect(422);
      await api('post', '/v1/delivery-challans', dcBody({ lines: [{ lineType: 'scrap', weight: '5' }] })).expect(422);
    });

    it('lists billed and unbilled challans, and a cancelled invoice releases its challan', async () => {
      const { dc, invoice } = await makeInvoice();
      const spare = (await api('post', '/v1/delivery-challans', dcBody()).expect(201)).body;

      const unbilled = (await api('get', `/v1/delivery-challans?customerId=${customerId}&status=unbilled`).expect(200)).body;
      expect(unbilled.items.map((d: { id: number }) => d.id)).toEqual([spare.id]);
      const billed = (await api('get', '/v1/delivery-challans?status=billed').expect(200)).body;
      expect(billed.items.map((d: { id: number }) => d.id)).toEqual([dc.id]);

      await api('post', `/v1/invoices/${invoice.id}/cancel`).expect(200);
      expect((await api('get', `/v1/delivery-challans/${dc.id}`)).body.billed).toBe(false);
    });

    it('cannot delete a challan an invoice uses', async () => {
      const { dc } = await makeInvoice();

      expect((await api('delete', `/v1/delivery-challans/${dc.id}`).expect(409)).body.detail).toBe('This document is used by an invoice and cannot be deleted');
    });
  });

  describe('invoices', () => {
    it('warns, but allows, billing a challan twice', async () => {
      const { dc } = await makeInvoice();

      const second = (await api('post', '/v1/invoices', invoiceBody(dc.id)).expect(201)).body;

      expect(second.warnings).toEqual([{ dcId: dc.id, message: `${dc.number} is already on INV-26-27-001. Make sure the same goods are not billed twice.` }]);
      const prefill = (await api('get', `/v1/invoices/prefill?ids=${dc.id}`).expect(200)).body;
      expect(prefill.warnings).toHaveLength(2);
    });

    it('enforces the tax rules', async () => {
      const dc = (await api('post', '/v1/delivery-challans', dcBody()).expect(201)).body;

      const both = await api('post', '/v1/invoices', invoiceBody(dc.id, { igstPercent: '5' })).expect(422);
      expect(both.body.errors[0].message).toBe('Use either CGST + SGST or IGST, not both');
      const half = await api('post', '/v1/invoices', invoiceBody(dc.id, { sgstPercent: null })).expect(422);
      expect(half.body.errors[0].message).toBe('CGST and SGST must both be given (usually equal)');
      await api('post', '/v1/invoices', invoiceBody(dc.id, { cgstPercent: '120', sgstPercent: '120' })).expect(422);

      const igst = (await api('post', '/v1/invoices', invoiceBody(dc.id, { cgstPercent: null, sgstPercent: null, igstPercent: '5', lines: [{ dcId: dc.id, description: 'Fabric', weight: '590', rate: '275', per: 'Kgs' }] })).expect(201)).body;
      expect(igst).toMatchObject({ igstAmount: '8112.50', roundedOff: '0.50', netAmount: '170363.00' });
    });

    it('ignores any amounts the browser sends', async () => {
      const dc = (await api('post', '/v1/delivery-challans', dcBody()).expect(201)).body;

      const response = await api('post', '/v1/invoices', { ...invoiceBody(dc.id), netAmount: '1.00', totalAmount: '1.00' });

      expect(response.status).toBe(422); // unknown fields are refused, never trusted
    });

    it('recomputes everything when an invoice is edited', async () => {
      const { dc, invoice } = await makeInvoice();

      const edited = (await api('put', `/v1/invoices/${invoice.id}`, invoiceBody(dc.id, {
        lines: [{ dcId: dc.id, description: 'Fabric', weight: '10', rate: '100', per: 'Kgs' }],
      })).expect(200)).body;

      expect(edited).toMatchObject({ totalAmount: '1000.00', cgstAmount: '25.00', netAmount: '1050.00', roundedOff: '0.00' });
    });

    it('cannot be cancelled while a live receipt pays it, and cannot be edited once cancelled', async () => {
      const { dc, invoice } = await makeInvoice();
      const receipt = (await api('post', '/v1/receipts', receiptBody(invoice.id, '1000')).expect(201)).body;

      const blocked = await api('post', `/v1/invoices/${invoice.id}/cancel`).expect(409);
      expect(blocked.body.detail).toBe(`Cancel receipt ${receipt.number} first`);

      await api('post', `/v1/receipts/${receipt.id}/cancel`).expect(200);
      const cancelled = (await api('post', `/v1/invoices/${invoice.id}/cancel`).expect(200)).body;
      expect(cancelled).toMatchObject({ status: 'cancelled', outstanding: '0.00' });
      await api('put', `/v1/invoices/${invoice.id}`, invoiceBody(dc.id)).expect(409);
      await api('post', `/v1/invoices/${invoice.id}/cancel`).expect(409);
    });

    it('is never deleted', async () => {
      const { invoice } = await makeInvoice();

      await api('delete', `/v1/invoices/${invoice.id}`).expect(404); // there is no delete route
    });

    it('filters the list by status', async () => {
      const { invoice } = await makeInvoice();
      await api('post', '/v1/receipts', receiptBody(invoice.id, '500316')).expect(201);
      const { invoice: second } = await makeInvoice();

      const paid = (await api('get', '/v1/invoices?status=paid').expect(200)).body;
      const pending = (await api('get', '/v1/invoices?status=pending').expect(200)).body;

      expect(paid.items.map((i: { id: number }) => i.id)).toEqual([invoice.id]);
      expect(pending.items.map((i: { id: number }) => i.id)).toEqual([second.id]);
      await api('get', '/v1/invoices?status=unknown').expect(422);
    });
  });

  describe('receipts', () => {
    it('refuses more than the outstanding balance, judged against what other receipts already paid', async () => {
      const { invoice } = await makeInvoice();
      await api('post', '/v1/receipts', receiptBody(invoice.id, '500000')).expect(201);

      const response = await api('post', '/v1/receipts', receiptBody(invoice.id, '317')).expect(422);

      expect(response.body.errors[0]).toEqual({ field: 'lines.0.receivedAmount', message: 'More than the outstanding balance of 316.00' });
      await api('post', '/v1/receipts', receiptBody(invoice.id, '316')).expect(201);
    });

    it('judges an edit without counting the receipt’s own earlier payment', async () => {
      const { invoice } = await makeInvoice();
      const receipt = (await api('post', '/v1/receipts', receiptBody(invoice.id, '400000')).expect(201)).body;

      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '500316')).expect(200);
      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '500317')).expect(422);
    });

    it('lets already over-paid history be saved unchanged or reduced, never increased', async () => {
      const { invoice } = await makeInvoice();
      const receipt = (await api('post', '/v1/receipts', receiptBody(invoice.id, '1000')).expect(201)).body;
      await t.dataSource.query('UPDATE receipt_lines SET received_amount = 600000 WHERE receipt_id = $1', [receipt.id]); // legacy over-payment

      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '600000')).expect(200);
      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '550000')).expect(200);
      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '550001')).expect(422);
    });

    it('applies one receipt to several invoices and keeps only lines with money', async () => {
      const { invoice: a } = await makeInvoice();
      const { invoice: b } = await makeInvoice();
      const { invoice: c } = await makeInvoice();

      const receipt = (await api('post', '/v1/receipts', {
        ...receiptBody(a.id, '100'),
        lines: [{ invoiceId: a.id, receivedAmount: '100' }, { invoiceId: b.id, debitCharges: '50' }, { invoiceId: c.id, receivedAmount: '0' }],
      }).expect(201)).body;

      expect(receipt.lines.map((l: { invoiceId: number }) => l.invoiceId)).toEqual([a.id, b.id]);
      expect(receipt).toMatchObject({ receivedAmount: '100.00', debitAmount: '50.00', totalAmount: '150.00' });
    });

    it('needs at least one amount, and a cheque needs its number and date', async () => {
      const { invoice } = await makeInvoice();

      const none = await api('post', '/v1/receipts', receiptBody(invoice.id, '0')).expect(422);
      expect(none.body.errors[0].message).toBe('Enter an amount against at least one invoice');
      const cheque = await api('post', '/v1/receipts', receiptBody(invoice.id, '10', { paymentMode: 'cheque' })).expect(422);
      expect((cheque.body.errors as Array<{ field: string }>).map((e) => e.field)).toEqual(['chequeNo', 'chequeDate']);
      await api('post', '/v1/receipts', receiptBody(invoice.id, '10', { paymentMode: 'online_transfer' })).expect(201); // transfer id is optional
    });

    it('refuses a cancelled invoice and an invoice of another customer', async () => {
      const { invoice } = await makeInvoice();
      await api('post', `/v1/invoices/${invoice.id}/cancel`).expect(200);
      await api('post', '/v1/receipts', receiptBody(invoice.id, '10')).expect(422);

      const { invoice: live } = await makeInvoice();
      await api('post', '/v1/receipts', receiptBody(live.id, '10', { customerId: otherCustomerId })).expect(422);
    });

    it('lists open invoices with the server-computed balance', async () => {
      const { invoice } = await makeInvoice();
      const { invoice: settled } = await makeInvoice();
      await api('post', '/v1/receipts', receiptBody(settled.id, '500316')).expect(201);
      const receipt = (await api('post', '/v1/receipts', receiptBody(invoice.id, '300000')).expect(201)).body;

      const open = (await api('get', `/v1/receipts/open-invoices?customerId=${customerId}`).expect(200)).body;
      expect(open).toEqual([expect.objectContaining({ invoiceId: invoice.id, outstanding: '200316.00', appliedByThisReceipt: '0.00' })]);

      const editing = (await api('get', `/v1/receipts/open-invoices?customerId=${customerId}&receiptId=${receipt.id}`).expect(200)).body;
      expect(editing).toEqual([expect.objectContaining({ invoiceId: invoice.id, outstanding: '500316.00', appliedByThisReceipt: '300000.00' })]);
    });

    it('is cancelled, not deleted, and a cancelled receipt frees the balance', async () => {
      const { invoice } = await makeInvoice();
      const receipt = (await api('post', '/v1/receipts', receiptBody(invoice.id, '500316')).expect(201)).body;
      expect((await api('get', `/v1/invoices/${invoice.id}`)).body.status).toBe('paid');

      const cancelled = (await api('post', `/v1/receipts/${receipt.id}/cancel`).expect(200)).body;

      expect(cancelled.status).toBe('cancelled');
      expect((await api('get', `/v1/invoices/${invoice.id}`)).body).toMatchObject({ status: 'pending', outstanding: '500316.00' });
      await api('put', `/v1/receipts/${receipt.id}`, receiptBody(invoice.id, '1')).expect(409);
      await api('post', `/v1/receipts/${receipt.id}/cancel`).expect(409);
      await api('delete', `/v1/receipts/${receipt.id}`).expect(404);
    });

    it('lets only one of two simultaneous full payments through', async () => {
      const { invoice } = await makeInvoice();

      const results = await Promise.all([
        api('post', '/v1/receipts', receiptBody(invoice.id, '500316')),
        api('post', '/v1/receipts', receiptBody(invoice.id, '500316')),
      ]);

      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 422]);
      expect((await api('get', `/v1/invoices/${invoice.id}`)).body.outstanding).toBe('0.00');
    });
  });

  describe('purchase orders and cost sheets', () => {
    it('totals a purchase order from rounded lines', async () => {
      const supplier = (await api('post', '/v1/suppliers', { name: 'Yarn Mills' })).body;

      const po = (await api('post', '/v1/purchase-orders', {
        companyId,
        supplierId: supplier.id,
        poDate: '2026-06-02',
        lines: [{ description: 'Cotton yarn 30s', hsnId: opt.hsn, weight: '2000', rate: '198.50', per: 'Kgs' }],
      }).expect(201)).body;

      expect(po).toMatchObject({ number: 'PO-001', totalWeight: '2000.000', totalAmount: '397000.00', supplier: 'Yarn Mills' });
      await api('delete', `/v1/purchase-orders/${po.id}`).expect(204);
    });

    it('stores a cost-efficiency sheet with plain times and an efficiency between 0 and 100', async () => {
      const machine = (await api('post', '/v1/machines', { name: 'Mayer 1' })).body;
      const body = {
        companyId,
        machineId: machine.id,
        customerId,
        processDate: '2026-06-03',
        shift: 'A',
        rolls: [{ rollTimeStart: '06:00', rollTimeEnd: '06:42', efficiency: '87.5', knitRate: '12' }],
      };

      const sheet = (await api('post', '/v1/cost-efficiency', body).expect(201)).body;
      expect(sheet).toMatchObject({ number: 'CE001', machine: 'Mayer 1' });
      expect(sheet.rolls[0]).toMatchObject({ rollTimeStart: '06:00', efficiency: '87.50' });

      await api('post', '/v1/cost-efficiency', { ...body, rolls: [{ efficiency: '101' }] }).expect(422);
      await api('post', '/v1/cost-efficiency', { ...body, rolls: [{ rollTimeStart: '6am' }] }).expect(422);
    });
  });

  describe('lists and permissions', () => {
    it('filters by customer and date range and pages newest first', async () => {
      await api('post', '/v1/quotes', quoteBody({ quoteDate: '2026-05-01' })).expect(201);
      await api('post', '/v1/quotes', quoteBody({ quoteDate: '2026-06-01' })).expect(201);
      await api('post', '/v1/quotes', quoteBody({ quoteDate: '2026-07-01', customerId: otherCustomerId })).expect(201);

      const all = (await api('get', '/v1/quotes').expect(200)).body;
      expect(all.items.map((q: { quoteDate: string }) => q.quoteDate)).toEqual(['2026-07-01', '2026-06-01', '2026-05-01']);

      const range = (await api('get', `/v1/quotes?customerId=${customerId}&from=2026-05-15&to=2026-06-30`).expect(200)).body;
      expect(range).toMatchObject({ total: 1, items: [expect.objectContaining({ quoteDate: '2026-06-01' })] });

      const searched = (await api('get', '/v1/quotes?q=other&pageSize=1').expect(200)).body;
      expect(searched.items).toHaveLength(1);
      expect(searched.total).toBe(1);
    });

    it('lets a viewer read but not write, and gates cancelling on its own permission', async () => {
      const { invoice } = await makeInvoice();
      const viewer = await bearerFor(t, 'viewer', ['Viewer']);

      await api('get', '/v1/invoices', undefined, viewer).expect(200);
      await api('post', '/v1/quotes', quoteBody(), viewer).expect(403);
      await api('post', `/v1/invoices/${invoice.id}/cancel`, undefined, viewer).expect(403);
      await request(t.http()).get('/v1/quotes').expect(401);
    });
  });
});
