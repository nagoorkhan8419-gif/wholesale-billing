import { describe, expect, it } from 'vitest'
import { amountInWords, formatMoney, roundOffDelta, toPaise } from './money'

describe('formatMoney', () => {
  it('groups the Indian way', () => {
    expect(formatMoney(12_500_000)).toBe('₹1,25,000')
    expect(formatMoney(125_000_000)).toBe('₹12,50,000')
  })
  it('drops the decimal when there are no paise', () => {
    expect(formatMoney(45_000)).toBe('₹450')
  })
  it('keeps the decimal when paise exist', () => {
    expect(formatMoney(46_150)).toBe('₹461.50')
  })
  it('signs a negative', () => {
    expect(formatMoney(-824_000)).toBe('-₹8,240')
  })
})

describe('toPaise', () => {
  it('parses rupee strings without float drift', () => {
    expect(toPaise('310.00')).toBe(31_000)
    expect(toPaise('0.1')).toBe(10)
    expect(toPaise(45.6)).toBe(4560)
  })
  it('rejects junk instead of reading the leading digits', () => {
    // parseFloat would return 12 here and import a wrong quantity in silence.
    expect(toPaise('12 pcs approx')).toBe(0)
    expect(toPaise('')).toBe(0)
    expect(toPaise('abc')).toBe(0)
  })
  it('tolerates the mess real spreadsheets contain', () => {
    expect(toPaise(' ₹1,250.50 ')).toBe(125_050)
    expect(toPaise('-6')).toBe(-600)
  })
})

describe('roundOffDelta', () => {
  it('nudges to the nearest rupee', () => {
    expect(roundOffDelta(1_938_150)).toBe(50) // Rs 19,381.50 -> 19,382
    expect(roundOffDelta(1_938_050)).toBe(50)
    expect(roundOffDelta(1_938_000)).toBe(0)
  })
})

describe('amountInWords', () => {
  it('writes the invoice total the statutory way', () => {
    // The design's own example.
    expect(amountInWords(1_938_000)).toBe(
      'Nineteen thousand three hundred eighty rupees only',
    )
    expect(amountInWords(1_846_000)).toBe(
      'Eighteen thousand four hundred sixty rupees only',
    )
  })
  it('counts in lakhs and crores, not millions', () => {
    expect(amountInWords(20_230_000)).toBe('Two lakh two thousand three hundred rupees only')
    expect(amountInWords(1_000_000_000)).toBe('One crore rupees only')
  })
  it('includes paise when they exist', () => {
    expect(amountInWords(46_150)).toBe('Four hundred sixty one rupees and fifty paise only')
  })
  it('handles zero', () => {
    expect(amountInWords(0)).toBe('Zero rupees only')
  })
})
