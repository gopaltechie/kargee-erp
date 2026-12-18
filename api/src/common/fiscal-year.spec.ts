import { fiscalYearLong, fiscalYearOf, fiscalYearShort, todayIst } from './fiscal-year.js';

describe('fiscal year (starts 1 April)', () => {
  it.each([
    ['2026-04-01', 2026],
    ['2026-12-31', 2026],
    ['2027-01-01', 2026],
    ['2027-03-31', 2026],
    ['2027-04-01', 2027],
  ])('%s belongs to FY starting %i', (date, expected) => {
    expect(fiscalYearOf(date)).toBe(expected);
  });

  it('formats the year as 26-27 and 2026-27', () => {
    expect(fiscalYearShort(2026)).toBe('26-27');
    expect(fiscalYearLong(2026)).toBe('2026-27');
    expect(fiscalYearShort(2099)).toBe('99-00');
  });

  it('rejects something that is not a date', () => {
    expect(() => fiscalYearOf('soon')).toThrow();
  });

  it('uses the Indian calendar day, not UTC', () => {
    // 20:00 UTC on 31 March is already 1 April 01:30 in India.
    expect(todayIst(new Date('2027-03-31T20:00:00Z'))).toBe('2027-04-01');
  });
});
