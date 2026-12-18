import {
  expandTokens,
  formatNumber,
  invoiceFormatProblem,
  longestPossibleNumber,
  SERIES_DEFAULTS,
  type SeriesSettings,
} from './numbering.format.js';

const series = (overrides: Partial<SeriesSettings>): SeriesSettings => ({
  prefix: '',
  suffix: '',
  digits: 3,
  restartYearly: false,
  startValue: 1,
  ...overrides,
});

describe('formatNumber', () => {
  it('pads the counter and adds prefix and suffix', () => {
    expect(formatNumber(series({ prefix: 'KRG-', suffix: '/KNT' }), 81, 2026)).toBe('KRG-081/KNT');
  });

  it('expands {FY} to 26-27 and {FY4} to 2026-27', () => {
    expect(formatNumber(series({ prefix: 'KRG-{FY}-' }), 81, 2026)).toBe('KRG-26-27-081');
    expect(formatNumber(series({ prefix: '{FY4}/' }), 5, 2026)).toBe('2026-27/005');
  });

  it('uses the fiscal year given, so a back-dated document gets the earlier year', () => {
    expect(formatNumber(series({ prefix: '{FY}-' }), 7, 2025)).toBe('25-26-007');
  });

  it('never truncates a counter wider than the digits', () => {
    expect(formatNumber(series({ digits: 3 }), 1234, 2026)).toBe('1234');
  });

  it('keeps a literal year typed by hand', () => {
    expect(formatNumber(series({ prefix: '26-27 ' }), 119, 2026)).toBe('26-27 119');
  });
});

describe('expandTokens', () => {
  it('replaces every occurrence', () => {
    expect(expandTokens('{FY}/{FY}', 2026)).toBe('26-27/26-27');
  });
});

describe('invoice numbers follow the GST standard', () => {
  it('accepts KRG-{FY}-000 style (13 characters)', () => {
    expect(invoiceFormatProblem(series({ prefix: 'KRG-{FY}-' }))).toBeUndefined();
  });

  it('measures the longest possible number, tokens included', () => {
    expect(longestPossibleNumber(series({ prefix: 'INV-{FY4}-', digits: 4 }))).toBe('INV-2099-00-9999');
    expect(invoiceFormatProblem(series({ prefix: 'INV-{FY4}-', digits: 4 }))).toBeUndefined();
  });

  it('refuses a series that could exceed 16 characters', () => {
    const problem = invoiceFormatProblem(series({ prefix: 'KARGEE-{FY4}-', digits: 4 }));

    expect(problem).toMatch(/longest possible number would be 19 characters; the limit is 16/);
  });

  it('refuses characters GST does not allow', () => {
    expect(invoiceFormatProblem(series({ prefix: 'INV#' }))).toMatch(/letters, digits/);
    expect(invoiceFormatProblem(series({ prefix: 'INV ' }))).toMatch(/letters, digits/);
  });

  it('allows slashes', () => {
    expect(invoiceFormatProblem(series({ prefix: 'KRG/{FY}/' }))).toBeUndefined();
  });
});

describe('default series', () => {
  it('start every document type with a valid format, invoices included', () => {
    expect(invoiceFormatProblem(SERIES_DEFAULTS.invoice)).toBeUndefined();
    expect(Object.keys(SERIES_DEFAULTS)).toHaveLength(8);
  });
});
