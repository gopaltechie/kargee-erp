import { describe, expect, it } from 'vitest'
import { amountInWords, fiscalYearOf, formatDate, formatMoney, formatWeight, todayIso } from './format'

describe('formatDate', () => {
  it('shows DD-MMM-YYYY and tolerates blanks', () => {
    expect(formatDate('2026-06-15')).toBe('15-Jun-2026')
    expect(formatDate('2026-06-15T10:00:00Z')).toBe('15-Jun-2026')
    expect(formatDate(null)).toBe('')
  })

  it('todayIso is the local calendar day', () => {
    expect(todayIso(new Date(2026, 5, 15, 23, 30))).toBe('2026-06-15')
  })
})

describe('formatMoney', () => {
  it('uses Indian grouping and two places', () => {
    expect(formatMoney('500316.00')).toBe('5,00,316.00')
    expect(formatMoney('1234567.5')).toBe('12,34,567.50')
    expect(formatMoney('999')).toBe('999.00')
    expect(formatMoney('-19.5')).toBe('-19.50')
    expect(formatMoney('')).toBe('')
  })

  it('formatWeight keeps three places', () => {
    expect(formatWeight('1900.75')).toBe('1900.750')
  })
})

describe('amountInWords (Indian system)', () => {
  it.each([
    ['500316.00', 'Rupees Five Lakh Three Hundred Sixteen Only'],
    ['170363', 'Rupees One Lakh Seventy Thousand Three Hundred Sixty Three Only'],
    ['0', 'Rupees Zero Only'],
    ['100000.56', 'Rupees One Lakh and Fifty Six Paise Only'],
    ['12345678.00', 'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only'],
    ['19', 'Rupees Nineteen Only'],
  ])('%s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words)
  })
})

describe('fiscalYearOf', () => {
  it('starts on 1 April', () => {
    expect(fiscalYearOf('2027-03-31')).toBe(2026)
    expect(fiscalYearOf('2027-04-01')).toBe(2027)
  })
})
