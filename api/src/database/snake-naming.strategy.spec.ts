import { SnakeNamingStrategy, toSnakeCase } from './snake-naming.strategy.js';

describe('toSnakeCase', () => {
  it.each([
    ['createdAt', 'created_at'],
    ['InvoiceLine', 'invoice_line'],
    ['gstin', 'gstin'],
    ['dcNo', 'dc_no'],
    ['HTTPStatus', 'http_status'],
  ])('%s -> %s', (input, expected) => {
    expect(toSnakeCase(input)).toBe(expected);
  });
});

describe('SnakeNamingStrategy', () => {
  const strategy = new SnakeNamingStrategy();

  it('snake-cases table and column names', () => {
    expect(strategy.tableName('DeliveryChallan', undefined)).toBe('delivery_challan');
    expect(strategy.columnName('totalWeight', undefined, [])).toBe('total_weight');
  });

  it('respects an explicit name', () => {
    expect(strategy.tableName('Quote', 'quotes')).toBe('quotes');
    expect(strategy.columnName('totalWeight', 'weight_total', [])).toBe('weight_total');
  });

  it('prefixes embedded columns', () => {
    expect(strategy.columnName('line1', undefined, ['billingAddress'])).toBe('billing_address_line1');
  });

  it('names join columns from the relation', () => {
    expect(strategy.joinColumnName('customer', 'id')).toBe('customer_id');
  });
});
