import { calculateInvoice, calculateOrder, taxProblem } from './invoice-calc.js';

describe('calculateInvoice', () => {
  it('INV001 from the workflow document: CGST + SGST 2.5%', () => {
    const figures = calculateInvoice(
      [
        { weight: '1180.250', rate: '245' },
        { weight: '720.500', rate: '260' },
      ],
      { cgstPercent: '2.5', sgstPercent: '2.5' },
    );

    expect(figures).toEqual({
      lineAmounts: ['289161.25', '187330.00'],
      totalWeight: '1900.750',
      totalAmount: '476491.25',
      cgstAmount: '11912.28',
      sgstAmount: '11912.28',
      igstAmount: '0.00',
      totalTaxAmount: '23824.56',
      roundedOff: '0.19',
      netAmount: '500316.00',
    });
  });

  it('INV003: IGST 5% with the half rounding up', () => {
    const figures = calculateInvoice([{ weight: '590', rate: '275' }], { igstPercent: '5' });

    expect(figures).toMatchObject({ totalAmount: '162250.00', igstAmount: '8112.50', roundedOff: '0.50', netAmount: '170363.00' });
  });

  it('allows a negative rounded-off', () => {
    const figures = calculateInvoice([{ weight: '1', rate: '100.40' }], {});

    expect(figures).toMatchObject({ totalAmount: '100.40', roundedOff: '-0.40', netAmount: '100.00' });
  });

  it('sums the rounded lines, not the unrounded product', () => {
    // two lines of 0.005 each: rounded separately 0.01 + 0.01 = 0.02 (summing first would give 0.01)
    const figures = calculateInvoice(
      [
        { weight: '0.001', rate: '5' },
        { weight: '0.001', rate: '5' },
      ],
      {},
    );

    expect(figures.totalAmount).toBe('0.02');
  });

  it('works with no tax at all', () => {
    expect(calculateInvoice([{ weight: '10', rate: '10' }], {})).toMatchObject({ totalTaxAmount: '0.00', netAmount: '100.00' });
  });
});

describe('calculateOrder (purchase order)', () => {
  it('2,000 kg at 198.50 is 397,000.00', () => {
    expect(calculateOrder([{ weight: '2000', rate: '198.50' }])).toEqual({
      lineAmounts: ['397000.00'],
      totalWeight: '2000.000',
      totalAmount: '397000.00',
    });
  });
});

describe('taxProblem', () => {
  it.each([
    [{ cgstPercent: '2.5', sgstPercent: '2.5' }, undefined],
    [{ igstPercent: '5' }, undefined],
    [{}, undefined],
    [{ cgstPercent: '0', sgstPercent: '0', igstPercent: '5' }, undefined],
    [{ cgstPercent: '2.5', sgstPercent: '2.5', igstPercent: '5' }, 'Use either CGST + SGST or IGST, not both'],
    [{ cgstPercent: '2.5' }, 'CGST and SGST must both be given (usually equal)'],
    [{ sgstPercent: '2.5', igstPercent: '' }, 'CGST and SGST must both be given (usually equal)'],
  ])('%j -> %s', (taxes, expected) => {
    expect(taxProblem(taxes)).toBe(expected);
  });
});
