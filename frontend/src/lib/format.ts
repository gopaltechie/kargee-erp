const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `2026-06-15` shown as `15-Jun-2026`. The API always sends and receives ISO dates. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const [year, month, day] = iso.slice(0, 10).split('-')
  const name = MONTHS[Number(month) - 1]
  return year && name && day ? `${day}-${name}-${year}` : iso
}

export function todayIso(now: Date = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

/** `1234567.5` -> `12,34,567.50`: Indian digit grouping, always two places. Works on the API's decimal text. */
export function formatMoney(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const text = typeof value === 'number' ? value.toFixed(2) : value
  const negative = text.startsWith('-')
  const [whole = '0', fraction = ''] = text.replace('-', '').split('.')
  const last3 = whole.slice(-3)
  const rest = whole.slice(0, -3)
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3
  return `${negative ? '-' : ''}${grouped}.${fraction.padEnd(2, '0').slice(0, 2)}`
}

/** Weights keep their three places: `1900.750`. */
export function formatWeight(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const text = typeof value === 'number' ? value.toFixed(3) : value
  const [whole = '0', fraction = ''] = text.split('.')
  return `${whole}.${fraction.padEnd(3, '0').slice(0, 3)}`
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function below100(n: number): string {
  return n < 20 ? (ONES[n] ?? '') : `${TENS[Math.floor(n / 10)] ?? ''}${n % 10 ? ` ${ONES[n % 10]}` : ''}`
}

function below1000(n: number): string {
  const hundreds = Math.floor(n / 100)
  const rest = n % 100
  return `${hundreds ? `${ONES[hundreds]} Hundred` : ''}${hundreds && rest ? ' ' : ''}${rest ? below100(rest) : ''}`
}

/** `500316.00` -> `Rupees Five Lakh Three Hundred Sixteen Only`; paise add `and Fifty Six Paise` (Indian system). */
export function amountInWords(amount: string | null | undefined): string {
  const [wholeText = '0', paiseText = '00'] = (amount ?? '0').replace(/,/g, '').split('.')
  const whole = Number(wholeText)
  const paise = Number(paiseText.padEnd(2, '0').slice(0, 2))
  if (!Number.isFinite(whole) || whole > 999_999_999_999) return ''
  const parts: string[] = []
  const crore = Math.floor(whole / 10_000_000)
  const lakh = Math.floor((whole % 10_000_000) / 100_000)
  const thousand = Math.floor((whole % 100_000) / 1000)
  const rest = whole % 1000
  if (crore) {
    const croreThousand = Math.floor(crore / 1000)
    parts.push(`${croreThousand ? `${below100(croreThousand)} Thousand ` : ''}${crore % 1000 ? below1000(crore % 1000) : ''}`.trim() + ' Crore')
  }
  if (lakh) parts.push(`${below100(lakh)} Lakh`)
  if (thousand) parts.push(`${below100(thousand)} Thousand`)
  if (rest) parts.push(below1000(rest))
  const rupees = parts.length > 0 ? parts.join(' ') : 'Zero'
  return `Rupees ${rupees}${paise ? ` and ${below100(paise)} Paise` : ''} Only`
}

/** Fiscal year (starts 1 April) of an ISO date, as its starting year. */
export function fiscalYearOf(iso: string): number {
  const [year = 0, month = 0] = iso.split('-').map(Number)
  return month < 4 ? year - 1 : year
}
