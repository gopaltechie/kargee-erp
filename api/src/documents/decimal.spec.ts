import { divRoundHalfUp, formatScaled, lineAmount, parseScaled, roundToRupee, sum, taxAmount } from './decimal.js';

describe('decimal parsing and formatting', () => {
  it('round-trips weights and money without floating point', () => {
    expect(formatScaled(parseScaled('1180.25', 3), 3)).toBe('1180.250');
    expect(formatScaled(parseScaled('0', 2), 2)).toBe('0.00');
    expect(formatScaled(parseScaled('0.07', 2), 2)).toBe('0.07');
    expect(formatScaled(parseScaled('999999999999.99', 2), 2)).toBe('999999999999.99');
  });

  it('refuses text that is not a plain decimal, or has too many places', () => {
    expect(() => parseScaled('1,180', 3)).toThrow();
    expect(() => parseScaled('-5', 3)).toThrow();
    expect(() => parseScaled('1e3', 3)).toThrow();
    expect(() => parseScaled('', 3)).toThrow();
    expect(() => parseScaled('1.2345', 3)).toThrow(/More than 3/);
  });

  it('formats negatives (rounded-off can be negative)', () => {
    expect(formatScaled(-19n, 2)).toBe('-0.19');
    expect(formatScaled(-12345n, 2)).toBe('-123.45');
  });
});

describe('half-up rounding', () => {
  it.each([
    [5n, 10n, 1n], // 0.5 -> 1
    [4n, 10n, 0n],
    [15n, 10n, 2n], // 1.5 -> 2
    [25n, 10n, 3n], // 2.5 -> 3 (not banker's rounding)
    [-5n, 10n, -1n],
    [0n, 7n, 0n],
  ])('%s / %s = %s', (numerator, denominator, expected) => {
    expect(divRoundHalfUp(numerator, denominator)).toBe(expected);
  });
});

describe('invoice arithmetic (the worked examples from the workflow document)', () => {
  const w = (text: string) => parseScaled(text, 3);
  const r = (text: string) => parseScaled(text, 2);

  it('line amount = weight x rate rounded to 2 places', () => {
    expect(formatScaled(lineAmount(w('1180.250'), r('245')), 2)).toBe('289161.25');
    expect(formatScaled(lineAmount(w('720.500'), r('260')), 2)).toBe('187330.00');
    expect(formatScaled(lineAmount(w('590'), r('275')), 2)).toBe('162250.00');
    expect(formatScaled(lineAmount(w('2000'), r('198.50')), 2)).toBe('397000.00');
  });

  it('rounds a line half-up: 0.005 of a rupee becomes a paisa', () => {
    // 1.001 kg x 1.50 = 1.5015 -> 1.50 ; 0.003 kg x 1.50 = 0.0045 -> 0.00 ; 0.001 x 5.00 = 0.005 -> 0.01
    expect(formatScaled(lineAmount(w('1.001'), r('1.50')), 2)).toBe('1.50');
    expect(formatScaled(lineAmount(w('0.003'), r('1.50')), 2)).toBe('0.00');
    expect(formatScaled(lineAmount(w('0.001'), r('5')), 2)).toBe('0.01');
  });

  it('tax = amount x percent / 100, rounded to 2 places', () => {
    const total = sum([lineAmount(w('1180.250'), r('245')), lineAmount(w('720.500'), r('260'))]);
    expect(formatScaled(total, 2)).toBe('476491.25');
    // 476491.25 x 2.5% = 11912.28125 -> 11912.28
    expect(formatScaled(taxAmount(total, r('2.5')), 2)).toBe('11912.28');
    expect(formatScaled(taxAmount(r('162250'), r('5')), 2)).toBe('8112.50');
  });

  it('rounds the net amount to the whole rupee, half-up', () => {
    expect(formatScaled(roundToRupee(r('500315.81')), 2)).toBe('500316.00');
    expect(formatScaled(roundToRupee(r('170362.50')), 2)).toBe('170363.00'); // the half goes up
    expect(formatScaled(roundToRupee(r('100.49')), 2)).toBe('100.00');
  });
});
