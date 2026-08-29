/**
 * The colour x size variant engine.
 *
 * Stock for every combination of a product lives in a single map field on the
 * product document -- `stock: { black__xl: 7, navy_blue__s: 2 }` -- rather than
 * one document per combination. 200 products beats 9,600 variant docs on a free
 * tier, and the whole catalog then fits in memory, which is what makes the
 * billing screen fast.
 *
 * Map keys are slugs, never raw labels. Firestore field paths only accept
 * letters, digits and underscore unquoted, so "Navy Blue" would need backtick
 * escaping and silently break a hand-built dot-path. We sidestep the whole class
 * of bug by slugging keys AND addressing them with FieldPath segments, which are
 * taken literally and need no escaping at all.
 */
import { FieldPath } from 'firebase/firestore'
import type { Paise } from '../data/schema'

export const AXIS_SEP = '__'

/**
 * "Navy Blue" -> "navy_blue". Prefixes a letter when the result would start
 * with a digit ("3XL" -> "c3xl"), because an unquoted field name may not.
 */
export function slugSegment(label: string): string {
  const s = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
  if (!s) return 'x'
  return /^[0-9]/.test(s) ? `c${s}` : s
}

/** ("Black", "XL") -> "black__xl" */
export function variantKey(color: string, size: string): string {
  return `${slugSegment(color)}${AXIS_SEP}${slugSegment(size)}`
}

export function splitVariantKey(key: string): { color: string; size: string } {
  const i = key.indexOf(AXIS_SEP)
  if (i < 0) return { color: key, size: '' }
  return { color: key.slice(0, i), size: key.slice(i + AXIS_SEP.length) }
}

/**
 * Addresses one entry of the stock map. FieldPath segments are literal, so this
 * is safe for any key the slugger can produce.
 */
export function stockPath(key: string): FieldPath {
  return new FieldPath('stock', key)
}

/** Finds the display label whose slug matches, so the UI can show "Navy Blue". */
export function labelForSlug(labels: string[], slug: string): string {
  return labels.find((l) => slugSegment(l) === slug) ?? slug
}

/** Every combination of a product, in the order the user listed the axes. */
export function allVariantKeys(colors: string[], sizes: string[]): string[] {
  const keys: string[] = []
  for (const c of colors) for (const s of sizes) keys.push(variantKey(c, s))
  return keys
}

/**
 * Price resolution, most specific wins:
 *   exact combination  ->  colour  ->  size  ->  the product's base price.
 * Overrides are sparse, so the common "one price for everything" case stores
 * nothing at all.
 */
export interface Priced {
  base: Paise
  overrides?: Record<string, Paise>
}

/** A size-only override is stored under the "__xl" form to keep it unambiguous. */
export function sizeOverrideKey(size: string): string {
  return `${AXIS_SEP}${slugSegment(size)}`
}

export function resolvePrice(
  priced: Priced,
  colorSlug: string,
  sizeSlug: string,
): Paise {
  const o = priced.overrides
  if (!o) return priced.base
  const exact = o[`${colorSlug}${AXIS_SEP}${sizeSlug}`]
  if (exact !== undefined) return exact
  const byColor = o[colorSlug]
  if (byColor !== undefined) return byColor
  const bySize = o[`${AXIS_SEP}${sizeSlug}`]
  if (bySize !== undefined) return bySize
  return priced.base
}

/**
 * Parses the power-user shorthand: "s2 m2 l2 xl2" -> { s: 2, m: 2, l: 2, xl: 2 }.
 *
 * This feeds the same quantity grid the thumb-driven flow uses -- it is a faster
 * way to fill the grid, not a second code path -- so the user always sees what
 * will be added before committing it.
 *
 * Accepted separators between a size and its quantity: none, "-", ":", "=", or
 * spaces. Entries are separated by commas or whitespace. Unknown sizes are
 * reported rather than silently dropped.
 */
export interface ShorthandResult {
  quantities: Record<string, number>
  unknown: string[]
}

export function parseSizeShorthand(
  input: string,
  knownSizes: string[],
): ShorthandResult {
  const bySlug = new Map(knownSizes.map((s) => [slugSegment(s), s]))
  const quantities: Record<string, number> = {}
  const unknown: string[] = []

  // Split on commas, and on whitespace that is not acting as a size/qty separator.
  const tokens = input
    .toLowerCase()
    .split(/[,;]+/)
    .flatMap((chunk) => chunk.match(/[a-z0-9]+(?:\s*[-:=]?\s*\d+)?/g) ?? [])

  for (const raw of tokens) {
    const token = raw.trim()
    if (!token) continue

    // Three shapes, tried most-explicit first. An explicit -/:/= separator
    // works for any size. Space and run-on forms are restricted to alphabetic
    // sizes, because with numeric sizes (waist 28-40) "302" cannot be told
    // apart from size 30 qty 2 and size 3 qty 02 -- so we flag it rather than
    // guess, and require the user to type "30-2".
    const explicit = token.match(/^(.+?)\s*[-:=]\s*(\d+)$/)
    const alphaSpaced = token.match(/^([a-z]+[a-z0-9]*?)\s+(\d+)$/)
    const alphaRun = token.match(/^([a-z]+)(\d+)$/)
    const m = explicit ?? alphaSpaced ?? alphaRun

    if (!m) {
      // Anything unparseable is surfaced, never silently dropped -- a swallowed
      // quantity is a wrong stock count nobody notices until stocktake.
      unknown.push(token)
      continue
    }

    const [, sizePart, qtyPart] = m
    const slug = slugSegment(sizePart)
    if (!bySlug.has(slug)) {
      unknown.push(sizePart.trim())
      continue
    }
    const qty = parseInt(qtyPart, 10)
    // Repeating a size adds, matching what a user typing quickly expects.
    quantities[slug] = (quantities[slug] ?? 0) + qty
  }

  return { quantities, unknown }
}

/** Total pieces across a size/qty map. */
export function totalQty(quantities: Record<string, number>): number {
  return Object.values(quantities).reduce((a, b) => a + b, 0)
}
