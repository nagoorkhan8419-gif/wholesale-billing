import { describe, expect, it } from 'vitest'
import { buildLine } from './invoices'
import type { Item } from './schema'

/**
 * The claim this whole design rests on: ONE typed line is ONE printed row and
 * FOUR separate stock movements. If these ever disagree, either the invoice
 * lies to the customer or the stock count silently drifts.
 */

const shirt = {
  id: 'item1',
  name: 'Cotton Shirt',
  sku: 'CS01',
  unit: 'pcs',
  hsnSac: '6205',
  gstRatePct: 5,
  priceInclusive: false,
  colors: ['Black', 'Navy Blue'],
  sizes: ['S', 'M', 'L', 'XL'],
  stock: { black__s: 10, black__m: 6, black__l: 18, black__xl: 4 },
} as unknown as Item

const line = {
  item: shirt,
  colorSlug: 'black',
  colorLabel: 'Black',
  sizes: [
    { slug: 's', label: 'S', qty: 2 },
    { slug: 'm', label: 'M', qty: 2 },
    { slug: 'l', label: 'L', qty: 2 },
    { slug: 'xl', label: 'XL', qty: 2 },
  ],
  rate: 45_000, // Rs 450
}

describe('buildLine', () => {
  it('keeps the four sizes as ONE printable group', () => {
    const { group } = buildLine(line, 'cgst_sgst')
    expect(group.sizes).toHaveLength(4)
    expect(group.totalQty).toBe(8)
    expect(group.colorLabel).toBe('Black')
    // What prints in the description cell.
    expect(group.sizes.map((s) => `${s.label}:${s.qty}`).join(' ')).toBe('S:2 M:2 L:2 XL:2')
  })

  it('fans the same line out into one stock delta per combination', () => {
    const { deltas } = buildLine(line, 'cgst_sgst')
    expect(Object.keys(deltas)).toHaveLength(4)
    // Negative: a sale takes stock out.
    expect(deltas).toEqual({
      black__s: -2,
      black__m: -2,
      black__l: -2,
      black__xl: -2,
    })
  })

  it('prices the whole run at the shared rate', () => {
    const { group } = buildLine(line, 'cgst_sgst')
    expect(group.taxableAmount).toBe(8 * 45_000)
    expect(group.taxAmount).toBe(18_000) // 5% of Rs 3,600
    expect(group.lineTotal).toBe(378_000)
  })

  it('backs tax out of an inclusive price without changing what the customer pays', () => {
    const inclusive = { ...line, item: { ...shirt, priceInclusive: true } as Item }
    const { group } = buildLine(inclusive, 'cgst_sgst')
    expect(group.lineTotal).toBe(8 * 45_000)
    expect(group.taxableAmount + group.taxAmount).toBe(group.lineTotal)
  })

  it('drops sizes left blank rather than writing zero-quantity movements', () => {
    const partial = {
      ...line,
      sizes: [
        { slug: 's', label: 'S', qty: 2 },
        { slug: 'm', label: 'M', qty: 0 },
        { slug: 'l', label: 'L', qty: 3 },
      ],
    }
    const { group, deltas } = buildLine(partial, 'cgst_sgst')
    expect(group.sizes).toHaveLength(2)
    expect(group.totalQty).toBe(5)
    expect(Object.keys(deltas)).toEqual(['black__s', 'black__l'])
  })

  it('carries no tax when the document has none', () => {
    const { group } = buildLine(line, 'none')
    expect(group.taxAmount).toBe(0)
    expect(group.gstRatePct).toBe(0)
    expect(group.lineTotal).toBe(8 * 45_000)
  })

  it('denormalizes the product identity so an old bill never changes', () => {
    const { group } = buildLine(line, 'cgst_sgst')
    expect(group.itemName).toBe('Cotton Shirt')
    expect(group.sku).toBe('CS01')
    expect(group.hsnSac).toBe('6205')
  })

  it('agrees between what prints and what moves', () => {
    const { group, deltas } = buildLine(line, 'cgst_sgst')
    const printed = group.sizes.reduce((s, x) => s + x.qty, 0)
    const moved = Object.values(deltas).reduce((s, q) => s + Math.abs(q), 0)
    // The invariant. If these ever diverge, stock silently drifts.
    expect(printed).toBe(moved)
  })
})
