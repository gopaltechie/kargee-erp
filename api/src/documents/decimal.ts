/**
 * Exact decimal arithmetic for weights, rates and money. Values are integers scaled by a power of ten
 * (weight 3 places, rate and money 2 places), so no floating point is ever involved. Rounding is half-up.
 */
export type Scaled = bigint;

const DECIMAL_TEXT = /^\d{1,12}(\.\d+)?$/;

/** Parses `"1180.250"` into thousandths (`scale` 3). Throws when the text has more places than `scale`. */
export function parseScaled(text: string, scale: number): Scaled {
  const cleaned = text.trim();
  if (!DECIMAL_TEXT.test(cleaned)) throw new Error(`Not a decimal number: ${text}`);
  const [whole = '0', fraction = ''] = cleaned.split('.');
  if (fraction.length > scale) throw new Error(`More than ${scale} decimal places: ${text}`);
  return BigInt(whole + fraction.padEnd(scale, '0'));
}

/** Formats scaled thousandths as `"1180.250"`. */
export function formatScaled(value: Scaled, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${fraction}` : ''}`;
}

/** `numerator / denominator` rounded half-up (away from zero on ties). Both must be integers; denominator > 0. */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const quotient = (abs * 2n + denominator) / (denominator * 2n);
  return negative ? -quotient : quotient;
}

/** weight (3 places) × rate (2 places) → amount (2 places), rounded half-up. */
export function lineAmount(weight: Scaled, rate: Scaled): Scaled {
  return divRoundHalfUp(weight * rate, 1000n);
}

/** amount (2 places) × percent (2 places, so 2.5% = 250) ÷ 100 → tax (2 places), rounded half-up. */
export function taxAmount(amount: Scaled, percent: Scaled): Scaled {
  return divRoundHalfUp(amount * percent, 10_000n);
}

/** Rounds an amount (2 places) to the whole rupee, half-up. */
export function roundToRupee(amount: Scaled): Scaled {
  return divRoundHalfUp(amount, 100n) * 100n;
}

export const sum = (values: Scaled[]): Scaled => values.reduce((total, value) => total + value, 0n);
