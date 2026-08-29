import { describe, expect, it } from 'vitest'
import { emptyMonth, grossProfit, marginPct, netProfit, recentMonthKeys } from './rollups'

/**
 * Profit is the number an owner makes decisions on, so the thing being tested
 * here is mostly that GST never leaks into it.
 */

const month = (over: Partial<ReturnType<typeof emptyMonth>> = {}) => ({
  ...emptyMonth('2026-08'),
  ...over,
})

describe('grossProfit', () => {
  it('excludes the GST collected from customers', () => {
    // Billed Rs 4,500 inclusive of 5% GST -> Rs 4,285.71 is actually revenue.
    const r = month({ salesTotal: 450_000, salesTaxable: 428_571, cogsTotal: 310_000 })
    expect(grossProfit(r)).toBe(118_571)
    // Using the billed total instead would claim Rs 1,400 -- the tax counted as earnings.
    expect(grossProfit(r)).not.toBe(r.salesTotal - r.cogsTotal)
  })

  it('equals revenue minus cost when there is no tax', () => {
    const r = month({ salesTotal: 450_000, salesTaxable: 450_000, cogsTotal: 310_000 })
    expect(grossProfit(r)).toBe(140_000)
  })

  it('falls back to the billed total for months rolled up before the split', () => {
    // salesTaxable absent: old data, until Rebuild profit is run.
    const r = month({ salesTotal: 450_000, salesTaxable: 0, cogsTotal: 310_000 })
    expect(grossProfit(r)).toBe(140_000)
  })

  it('goes negative when goods are sold below cost', () => {
    const r = month({ salesTotal: 100_000, salesTaxable: 95_238, cogsTotal: 120_000 })
    expect(grossProfit(r)).toBeLessThan(0)
  })
})

describe('netProfit', () => {
  it('subtracts every expense, including ones tied to a purchase', () => {
    const r = month({
      salesTotal: 450_000,
      salesTaxable: 428_571,
      cogsTotal: 310_000,
      expensesTotal: 50_000,
    })
    expect(netProfit(r)).toBe(grossProfit(r) - 50_000)
    expect(netProfit(r)).toBe(68_571)
  })

  it('is the same as gross when nothing was spent', () => {
    const r = month({ salesTotal: 450_000, salesTaxable: 428_571, cogsTotal: 310_000 })
    expect(netProfit(r)).toBe(grossProfit(r))
  })
})

describe('marginPct', () => {
  it('measures against ex-GST revenue', () => {
    const r = month({ salesTotal: 450_000, salesTaxable: 428_571, cogsTotal: 310_000 })
    expect(marginPct(r)).toBeCloseTo(27.67, 1)
  })

  it('is zero rather than NaN in a month with no sales', () => {
    expect(marginPct(month())).toBe(0)
  })
})

describe('recentMonthKeys', () => {
  it('walks back from the given month, newest first', () => {
    const keys = recentMonthKeys(3, new Date(2026, 7, 29))
    expect(keys).toEqual(['2026-08', '2026-07', '2026-06'])
  })

  it('crosses a year boundary correctly', () => {
    const keys = recentMonthKeys(3, new Date(2026, 1, 15))
    expect(keys).toEqual(['2026-02', '2026-01', '2025-12'])
  })
})
