/**
 * All money is an integer count of minor units (paise). Floats are never stored.
 * 12.50 rupees is 1250. This removes every accumulated-rounding class of bug
 * from invoice totals.
 */

import type { Paise } from '../data/schema'

/** Half-up rounding. JS Math.round is half-ceiling, which skews negatives. */
export function roundHalfUp(n: number): number {
  return n < 0 ? -Math.round(-n) : Math.round(n)
}

/**
 * "12.5" | 12.5 -> 1250 paise. Returns 0 for anything that is not cleanly a
 * number.
 *
 * Deliberately stricter than parseFloat, which reads "12 pcs approx" as 12 and
 * would import a wrong quantity in silence. Sheet imports depend on junk being
 * rejected here rather than quietly coerced. Commas, currency symbols and
 * surrounding spaces are tolerated because real spreadsheets contain them.
 */
export function toPaise(rupees: string | number): Paise {
  if (typeof rupees === 'number') {
    return Number.isFinite(rupees) ? roundHalfUp(rupees * 100) : 0
  }
  const cleaned = rupees.trim().replace(/[\u20b9,\s]/g, '')
  if (!/^-?\d*\.?\d+$/.test(cleaned)) return 0
  const n = Number(cleaned)
  return Number.isFinite(n) ? roundHalfUp(n * 100) : 0
}

/** True when a spreadsheet cell is cleanly a number. Used by the import validator. */
export function isNumeric(value: string): boolean {
  const cleaned = value.trim().replace(/[\u20b9,\s]/g, '')
  return cleaned !== '' && /^-?\d*\.?\d+$/.test(cleaned)
}

/** 1250 -> 12.5 */
export function toRupees(p: Paise): number {
  return p / 100
}

/** Multiply a paise amount by a fractional quantity, returning whole paise. */
export function mulQty(rate: Paise, qty: number): Paise {
  return roundHalfUp(rate * qty)
}

/** Apply a percentage to a paise amount, returning whole paise. */
export function pct(amount: Paise, percentage: number): Paise {
  return roundHalfUp((amount * percentage) / 100)
}

/** Difference to the nearest whole rupee, e.g. 12345 -> -45 (so total becomes 12300). */
export function roundOffDelta(total: Paise): Paise {
  return roundHalfUp(total / 100) * 100 - total
}

/**
 * Indian grouping, and -- per the design -- never a decimal unless paise exist.
 * A wholesaler reads whole rupees all day; ".00" is noise on every row.
 */
export function formatMoney(p: Paise, symbol = '\u20b9', locale = 'en-IN'): string {
  const whole = p % 100 === 0
  const v = Math.abs(p) / 100
  const s = v.toLocaleString(locale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return `${p < 0 ? '-' : ''}${symbol}${s}`
}

/** Always two decimals. The printed invoice is a document, not a screen. */
export function formatMoneyExact(p: Paise, locale = 'en-IN'): string {
  return (Math.abs(p) / 100).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
]
const TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
]

function underThousand(n: number): string {
  if (n < 20) return ONES[n]
  if (n < 100) return (TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim()
  return (ONES[Math.floor(n / 100)] + ' hundred ' + underThousand(n % 100)).trim()
}

/**
 * "Nineteen thousand three hundred eighty rupees only".
 *
 * Indian scale (lakh, crore), not the short scale -- a GST invoice printed in
 * India is read by people who count in lakhs, and "amount in words" is a
 * statutory field.
 */
export function amountInWords(p: Paise): string {
  const rupees = Math.floor(Math.abs(p) / 100)
  const paise = Math.abs(p) % 100
  if (rupees === 0 && paise === 0) return 'Zero rupees only'

  const parts: string[] = []
  const scales: [number, string][] = [
    [10_000_000, 'crore'],
    [100_000, 'lakh'],
    [1_000, 'thousand'],
  ]

  let rest = rupees
  for (const [size, name] of scales) {
    const count = Math.floor(rest / size)
    if (count > 0) {
      parts.push(`${underThousand(count)} ${name}`)
      rest %= size
    }
  }
  if (rest > 0) parts.push(underThousand(rest))

  const words = parts.join(' ').replace(/\s+/g, ' ').trim()
  const rupeeText = rupees > 0 ? `${words} rupees` : ''
  const paiseText = paise > 0 ? `${underThousand(paise)} paise` : ''
  const joined = [rupeeText, paiseText].filter(Boolean).join(' and ')
  return joined.charAt(0).toUpperCase() + joined.slice(1) + ' only'
}
