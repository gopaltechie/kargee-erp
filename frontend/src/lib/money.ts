/**
 * Exact decimal arithmetic for the invoice preview. It mirrors the server rules (half-up, rounded lines, rounded taxes,
 * net to the whole rupee) so the screen shows what will be saved. The server always recomputes and is authoritative.
 */
export type Scaled = bigint

const DECIMAL = /^\d{1,12}(\.\d+)?$/

/** `"1180.25"` into thousandths for scale 3. Returns `null` when the text is not a plain decimal or has too many places. */
export function parseScaled(text: string | null | undefined, scale: number): Scaled | null {
  const cleaned = (text ?? '').replace(/,/g, '').trim()
  if (!DECIMAL.test(cleaned)) return null
  const [whole = '0', fraction = ''] = cleaned.split('.')
  if (fraction.length > scale) return null
  return BigInt(whole + fraction.padEnd(scale, '0'))
}

export function formatScaled(value: Scaled, scale: number): string {
  const negative = value < 0n
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0')
  const whole = digits.slice(0, digits.length - scale)
  const fraction = digits.slice(digits.length - scale)
  return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${fraction}` : ''}`
}

export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n
  const abs = negative ? -numerator : numerator
  const quotient = (abs * 2n + denominator) / (denominator * 2n)
  return negative ? -quotient : quotient
}

export const sum = (values: Scaled[]): Scaled => values.reduce((total, value) => total + value, 0n)

export const lineAmount = (weight: Scaled, rate: Scaled): Scaled => divRoundHalfUp(weight * rate, 1000n)
export const taxAmount = (amount: Scaled, percent: Scaled): Scaled => divRoundHalfUp(amount * percent, 10_000n)
export const roundToRupee = (amount: Scaled): Scaled => divRoundHalfUp(amount, 100n) * 100n

export interface PricedLine {
  weight: string
  rate: string
}

export interface Figures {
  lineAmounts: Array<string | null>
  totalWeight: string
  totalAmount: string
  cgstAmount: string
  sgstAmount: string
  igstAmount: string
  totalTaxAmount: string
  roundedOff: string
  netAmount: string
}

/** Lines with a missing or invalid weight or rate count as zero while the user is still typing. */
export function calculateFigures(lines: PricedLine[], taxes: { cgst: string; sgst: string; igst: string }): Figures {
  const amounts = lines.map((line) => {
    const weight = parseScaled(line.weight, 3)
    const rate = parseScaled(line.rate, 2)
    return weight !== null && rate !== null ? lineAmount(weight, rate) : null
  })
  const total = sum(amounts.map((amount) => amount ?? 0n))
  const percent = (text: string) => parseScaled(text, 2) ?? 0n
  const cgst = taxAmount(total, percent(taxes.cgst))
  const sgst = taxAmount(total, percent(taxes.sgst))
  const igst = taxAmount(total, percent(taxes.igst))
  const gross = total + cgst + sgst + igst
  const net = roundToRupee(gross)
  return {
    lineAmounts: amounts.map((amount) => (amount === null ? null : formatScaled(amount, 2))),
    totalWeight: formatScaled(sum(lines.map((line) => parseScaled(line.weight, 3) ?? 0n)), 3),
    totalAmount: formatScaled(total, 2),
    cgstAmount: formatScaled(cgst, 2),
    sgstAmount: formatScaled(sgst, 2),
    igstAmount: formatScaled(igst, 2),
    totalTaxAmount: formatScaled(cgst + sgst + igst, 2),
    roundedOff: formatScaled(net - gross, 2),
    netAmount: formatScaled(net, 2),
  }
}

/** Sum of weights (3 places) of lines whose weight parses; used for quote, contract, GRN and challan totals. */
export function totalOf(values: Array<string | null | undefined>, scale: number): string {
  return formatScaled(sum(values.map((value) => parseScaled(value ?? '', scale) ?? 0n)), scale)
}
