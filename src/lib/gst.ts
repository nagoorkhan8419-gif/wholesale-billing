/**
 * Pure Indian GST math. No Firestore, no React -- so it can be golden-tested.
 *
 * Rules implemented:
 *  - Intra-state (party state == org state) splits into CGST + SGST at half rate each.
 *  - Inter-state charges IGST at the full rate.
 *  - GST disabled entirely -> taxMode 'none', a plain non-tax invoice.
 *  - Prices may be tax-inclusive or exclusive, per line.
 *  - Optional round-off of the grand total to the nearest rupee.
 */

import type { Paise, TaxMode } from '../data/schema'
import { mulQty, pct, roundHalfUp, roundOffDelta } from './money'

export interface TaxContext {
  gstEnabled: boolean
  orgStateCode: string
  partyStateCode: string
  roundOff: boolean
}

/** Just the money inputs -- a line's identity is none of this module's business. */
export interface AmountInput {
  qty: number
  rate: Paise
  gstRatePct: number
  priceInclusive: boolean
}

export interface Amounts {
  taxableAmount: Paise
  taxAmount: Paise
  lineTotal: Paise
  /** The rate actually applied: zero when the document carries no tax. */
  appliedRatePct: number
}

export interface DocTotals {
  subTotal: Paise
  cgst: Paise
  sgst: Paise
  igst: Paise
  roundOff: Paise
  grandTotal: Paise
}

export function resolveTaxMode(ctx: TaxContext): TaxMode {
  if (!ctx.gstEnabled) return 'none'
  // An unregistered party (no state on file) is treated as intra-state supply.
  if (!ctx.partyStateCode) return 'cgst_sgst'
  return ctx.partyStateCode === ctx.orgStateCode ? 'cgst_sgst' : 'igst'
}

export function computeAmounts(input: AmountInput, mode: TaxMode): Amounts {
  const gross = mulQty(input.rate, input.qty)
  const rate = mode === 'none' ? 0 : input.gstRatePct

  let taxableAmount: Paise
  let taxAmount: Paise

  if (rate === 0) {
    taxableAmount = gross
    taxAmount = 0
  } else if (input.priceInclusive) {
    // Back out the tax already baked into the price.
    taxableAmount = roundHalfUp((gross * 100) / (100 + rate))
    taxAmount = gross - taxableAmount
  } else {
    taxableAmount = gross
    taxAmount = pct(gross, rate)
  }

  return {
    taxableAmount,
    taxAmount,
    lineTotal: taxableAmount + taxAmount,
    appliedRatePct: rate,
  }
}

export function computeTotals(
  lines: Pick<Amounts, 'taxableAmount' | 'taxAmount'>[],
  mode: TaxMode,
  applyRoundOff: boolean,
): DocTotals {
  let subTotal = 0
  let cgst = 0
  let sgst = 0
  let igst = 0

  for (const l of lines) {
    subTotal += l.taxableAmount
    if (mode === 'cgst_sgst') {
      // Split per line, not on the summed total: halving each line and taking
      // the remainder as SGST guarantees cgst + sgst == total tax to the paise.
      const half = roundHalfUp(l.taxAmount / 2)
      cgst += half
      sgst += l.taxAmount - half
    } else if (mode === 'igst') {
      igst += l.taxAmount
    }
  }

  const beforeRound = subTotal + cgst + sgst + igst
  const roundOff = applyRoundOff ? roundOffDelta(beforeRound) : 0

  return {
    subTotal,
    cgst,
    sgst,
    igst,
    roundOff,
    grandTotal: beforeRound + roundOff,
  }
}
