import { describe, expect, it } from 'vitest'
import { calculateFigures, formatScaled, parseScaled, totalOf } from './money'

describe('parseScaled', () => {
  it('reads plain decimals and ignores typed commas', () => {
    expect(parseScaled('1,180.25', 3)).toBe(1180250n)
    expect(parseScaled('0', 2)).toBe(0n)
  })

  it('refuses text that is not a number or has too many places', () => {
    expect(parseScaled('', 3)).toBeNull()
    expect(parseScaled('-5', 3)).toBeNull()
    expect(parseScaled('1e3', 3)).toBeNull()
    expect(parseScaled('1.2345', 3)).toBeNull()
  })
})

describe('calculateFigures', () => {
  it('shows what the server will save for INV001 (CGST + SGST 2.5%)', () => {
    const figures = calculateFigures(
      [
        { weight: '1180.250', rate: '245' },
        { weight: '720.500', rate: '260' },
      ],
      { cgst: '2.5', sgst: '2.5', igst: '' },
    )

    expect(figures).toMatchObject({
      lineAmounts: ['289161.25', '187330.00'],
      totalWeight: '1900.750',
      totalAmount: '476491.25',
      cgstAmount: '11912.28',
      sgstAmount: '11912.28',
      totalTaxAmount: '23824.56',
      roundedOff: '0.19',
      netAmount: '500316.00',
    })
  })

  it('rounds half up on the rupee (INV003, IGST 5%)', () => {
    const figures = calculateFigures([{ weight: '590', rate: '275' }], { cgst: '', sgst: '', igst: '5' })

    expect(figures).toMatchObject({ igstAmount: '8112.50', roundedOff: '0.50', netAmount: '170363.00' })
  })

  it('treats half-typed lines as zero instead of failing', () => {
    const figures = calculateFigures([{ weight: '10', rate: '' }, { weight: '2', rate: '5' }], { cgst: '', sgst: '', igst: '' })

    expect(figures.lineAmounts).toEqual([null, '10.00'])
    expect(figures.netAmount).toBe('10.00')
  })
})

describe('totalOf', () => {
  it('sums valid entries and skips blanks', () => {
    expect(totalOf(['1.5', '', undefined, '2.25'], 3)).toBe('3.750')
    expect(formatScaled(-19n, 2)).toBe('-0.19')
  })
})
