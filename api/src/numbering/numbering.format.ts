import { fiscalYearLong, fiscalYearShort } from '../common/fiscal-year.js';

export const DOC_TYPES = ['quote', 'contract', 'grn', 'dc', 'invoice', 'receipt', 'po', 'costeff'] as const;
export type DocType = (typeof DOC_TYPES)[number];

export interface SeriesSettings {
  prefix: string;
  suffix: string;
  digits: number;
  restartYearly: boolean;
  startValue: number;
}

/** GST rule 46: an invoice serial number is at most 16 characters, from letters, digits, `-` and `/`. */
export const INVOICE_NUMBER_MAX_LENGTH = 16;
const INVOICE_NUMBER_CHARS = /^[A-Za-z0-9/-]*$/;

/** Replaces `{FY}` with `26-27` and `{FY4}` with `2026-27` for the given fiscal year. */
export function expandTokens(text: string, fiscalYear: number): string {
  return text.replaceAll('{FY4}', fiscalYearLong(fiscalYear)).replaceAll('{FY}', fiscalYearShort(fiscalYear));
}

/** number = prefix + counter padded with zeros to `digits` + suffix. */
export function formatNumber(settings: SeriesSettings, counter: number, fiscalYear: number): string {
  const padded = String(counter).padStart(settings.digits, '0');
  return `${expandTokens(settings.prefix, fiscalYear)}${padded}${expandTokens(settings.suffix, fiscalYear)}`;
}

/** The longest number the settings could ever produce (every token expanded, the counter at full width). */
export function longestPossibleNumber(settings: SeriesSettings): string {
  return formatNumber(settings, Number('9'.repeat(settings.digits)), 2099);
}

/** Why a series cannot be used for GST invoices, or `undefined` when it is fine. */
export function invoiceFormatProblem(settings: SeriesSettings): string | undefined {
  const longest = longestPossibleNumber(settings);
  if (!INVOICE_NUMBER_CHARS.test(longest)) {
    return 'Invoice numbers may contain only letters, digits, "-" and "/"';
  }
  if (longest.length > INVOICE_NUMBER_MAX_LENGTH) {
    return `The longest possible number would be ${longest.length} characters; the limit is ${INVOICE_NUMBER_MAX_LENGTH}`;
  }
  return undefined;
}

export interface SeriesDefaults extends SeriesSettings {
  /** Table that holds the documents, used to skip a number that is already taken. Never user input. */
  table: string;
}

/** Starting formats for a new company. The user edits them on the Numbering screen. */
export const SERIES_DEFAULTS: Record<DocType, SeriesDefaults> = {
  quote: { prefix: 'QT-', suffix: '', digits: 3, restartYearly: false, startValue: 1, table: 'quotes' },
  contract: { prefix: 'CT-', suffix: '', digits: 3, restartYearly: false, startValue: 1, table: 'contracts' },
  grn: { prefix: 'GRN-{FY}-', suffix: '', digits: 3, restartYearly: true, startValue: 1, table: 'grns' },
  dc: { prefix: 'DC-{FY}-', suffix: '', digits: 3, restartYearly: true, startValue: 1, table: 'delivery_challans' },
  invoice: { prefix: 'INV-{FY}-', suffix: '', digits: 3, restartYearly: true, startValue: 1, table: 'invoices' },
  receipt: { prefix: 'RC-', suffix: '', digits: 3, restartYearly: false, startValue: 1, table: 'receipts' },
  po: { prefix: 'PO-', suffix: '', digits: 3, restartYearly: false, startValue: 1, table: 'purchase_orders' },
  costeff: { prefix: 'CE', suffix: '', digits: 3, restartYearly: false, startValue: 1, table: 'cost_efficiency_sheets' },
};
