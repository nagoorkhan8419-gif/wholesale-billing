import { describe, expect, it } from 'vitest'
import { computeAmounts, computeTotals, resolveTaxMode } from './gst'
import type { AmountInput, TaxContext } from './gst'

const ctx = (over: Partial<TaxContext> = {}): TaxContext => ({
  gstEnabled: true,
  orgStateCode: '33',
  partyStateCode: '33',
  roundOff: true,
  ...over,
})

const line = (over: Partial<AmountInput> = {}): AmountInput => ({
  qty: 1,
  rate: 10000, // Rs 100.00
  gstRatePct: 18,
  priceInclusive: false,
  ...over,
})

describe('resolveTaxMode', () => {
  it('splits CGST/SGST within the same state', () => {
    expect(resolveTaxMode(ctx())).toBe('cgst_sgst')
  })
  it('charges IGST across states', () => {
    expect(resolveTaxMode(ctx({ partyStateCode: '29' }))).toBe('igst')
  })
  it('treats a party with no state on file as intra-state', () => {
    expect(resolveTaxMode(ctx({ partyStateCode: '' }))).toBe('cgst_sgst')
  })
  it('disables tax entirely when GST is off', () => {
    expect(resolveTaxMode(ctx({ gstEnabled: false }))).toBe('none')
  })
})

describe('computeAmounts', () => {
  it('adds tax on top of an exclusive price', () => {
    const l = computeAmounts(line({ qty: 2 }), 'cgst_sgst')
    expect(l.taxableAmount).toBe(20000)
    expect(l.taxAmount).toBe(3600)
    expect(l.lineTotal).toBe(23600)
  })

  it('backs tax out of an inclusive price', () => {
    const l = computeAmounts(
      line({ rate: 11800, priceInclusive: true }),
      'cgst_sgst',
    )
    expect(l.taxableAmount).toBe(10000)
    expect(l.taxAmount).toBe(1800)
    // The customer still pays exactly the marked price.
    expect(l.lineTotal).toBe(11800)
  })

  it('charges nothing when tax mode is none', () => {
    const l = computeAmounts(line({ qty: 2 }), 'none')
    expect(l.taxAmount).toBe(0)
    expect(l.appliedRatePct).toBe(0)
    expect(l.lineTotal).toBe(20000)
  })
})

describe('computeTotals', () => {
  it('never loses a paise when splitting an odd tax into CGST + SGST', () => {
    // 5% of Rs 3.33 is 16.65 paise -> 17 paise, which cannot be halved evenly.
    const l = computeAmounts(line({ rate: 333, gstRatePct: 5 }), 'cgst_sgst')
    expect(l.taxAmount).toBe(17)

    const t = computeTotals([l], 'cgst_sgst', false)
    expect(t.cgst + t.sgst).toBe(l.taxAmount)
    expect(t.grandTotal).toBe(l.taxableAmount + l.taxAmount)
  })

  it('puts the whole tax in IGST for inter-state supply', () => {
    const l = computeAmounts(line({ qty: 2 }), 'igst')
    const t = computeTotals([l], 'igst', true)
    expect(t.igst).toBe(3600)
    expect(t.cgst).toBe(0)
    expect(t.sgst).toBe(0)
  })

  it('rounds the grand total to the nearest rupee', () => {
    const l = computeAmounts(line({ rate: 33333, gstRatePct: 18 }), 'igst')
    const t = computeTotals([l], 'igst', true)
    expect(t.grandTotal % 100).toBe(0)
    expect(t.subTotal + t.igst + t.roundOff).toBe(t.grandTotal)
  })

  it('leaves the total alone when round-off is disabled', () => {
    const l = computeAmounts(line({ rate: 33333, gstRatePct: 18 }), 'igst')
    const t = computeTotals([l], 'igst', false)
    expect(t.roundOff).toBe(0)
    expect(t.grandTotal).toBe(t.subTotal + t.igst)
  })
})

describe('a whole document', () => {
  const build = (inputs: AmountInput[], c: TaxContext) => {
    const mode = resolveTaxMode(c)
    const lines = inputs.map((i) => computeAmounts(i, mode))
    return { taxMode: mode, totals: computeTotals(lines, mode, c.roundOff) }
  }

  it('produces a consistent intra-state invoice', () => {
    const { taxMode, totals } = build(
      [line({ qty: 2 }), line({ rate: 5000, gstRatePct: 12 })],
      ctx(),
    )
    expect(taxMode).toBe('cgst_sgst')
    expect(totals.subTotal).toBe(25000)
    expect(totals.cgst + totals.sgst).toBe(3600 + 600)
    expect(totals.igst).toBe(0)
    expect(totals.grandTotal).toBe(
      totals.subTotal + totals.cgst + totals.sgst + totals.roundOff,
    )
  })

  it('produces a plain invoice with GST switched off', () => {
    const { taxMode, totals } = build([line({ qty: 3 })], ctx({ gstEnabled: false }))
    expect(taxMode).toBe('none')
    expect(totals.cgst + totals.sgst + totals.igst).toBe(0)
    expect(totals.subTotal).toBe(30000)
  })
})
