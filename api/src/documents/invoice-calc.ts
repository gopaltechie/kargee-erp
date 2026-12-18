import { formatScaled, lineAmount, parseScaled, roundToRupee, sum, taxAmount } from './decimal.js';

export interface PricedLine {
  /** Decimal text, at most 3 places. */
  weight: string;
  /** Decimal text, at most 2 places. */
  rate: string;
}

export interface TaxRates {
  cgstPercent?: string | null;
  sgstPercent?: string | null;
  igstPercent?: string | null;
}

export interface InvoiceFigures {
  lineAmounts: string[];
  totalWeight: string;
  totalAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalTaxAmount: string;
  roundedOff: string;
  netAmount: string;
}

const percentOf = (text?: string | null) => parseScaled(text?.trim() ? text : '0', 2);

/**
 * The invoice rules, in order: round each line, sum the rounded lines, round each tax, sum the taxes, round the
 * gross to the whole rupee. The server always recomputes this; figures sent by a browser are ignored.
 */
export function calculateInvoice(lines: PricedLine[], taxes: TaxRates): InvoiceFigures {
  const amounts = lines.map((line) => lineAmount(parseScaled(line.weight, 3), parseScaled(line.rate, 2)));
  const totalAmount = sum(amounts);
  const cgst = taxAmount(totalAmount, percentOf(taxes.cgstPercent));
  const sgst = taxAmount(totalAmount, percentOf(taxes.sgstPercent));
  const igst = taxAmount(totalAmount, percentOf(taxes.igstPercent));
  const totalTax = cgst + sgst + igst;
  const gross = totalAmount + totalTax;
  const net = roundToRupee(gross);
  return {
    lineAmounts: amounts.map((amount) => formatScaled(amount, 2)),
    totalWeight: formatScaled(sum(lines.map((line) => parseScaled(line.weight, 3))), 3),
    totalAmount: formatScaled(totalAmount, 2),
    cgstAmount: formatScaled(cgst, 2),
    sgstAmount: formatScaled(sgst, 2),
    igstAmount: formatScaled(igst, 2),
    totalTaxAmount: formatScaled(totalTax, 2),
    roundedOff: formatScaled(net - gross, 2),
    netAmount: formatScaled(net, 2),
  };
}

/** A purchase order has no tax: lines rounded, then summed. */
export function calculateOrder(lines: PricedLine[]): { lineAmounts: string[]; totalWeight: string; totalAmount: string } {
  const figures = calculateInvoice(lines, {});
  return { lineAmounts: figures.lineAmounts, totalWeight: figures.totalWeight, totalAmount: figures.totalAmount };
}

/** Why the tax percentages cannot be used, or `undefined` when they are fine. */
export function taxProblem(taxes: TaxRates): string | undefined {
  const cgst = percentOf(taxes.cgstPercent);
  const sgst = percentOf(taxes.sgstPercent);
  const igst = percentOf(taxes.igstPercent);
  if (igst > 0n && (cgst > 0n || sgst > 0n)) return 'Use either CGST + SGST or IGST, not both';
  if ((cgst > 0n) !== (sgst > 0n)) return 'CGST and SGST must both be given (usually equal)';
  return undefined;
}
