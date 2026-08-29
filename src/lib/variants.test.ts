import { FieldPath } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'
import {
  allVariantKeys,
  labelForSlug,
  parseSizeShorthand,
  resolvePrice,
  sizeOverrideKey,
  slugSegment,
  splitVariantKey,
  stockPath,
  totalQty,
  variantKey,
} from './variants'

const LETTER = ['S', 'M', 'L', 'XL']
const WAIST = ['28', '30', '32', '34']

describe('slugSegment', () => {
  it('makes a legal unquoted Firestore field name from a colour label', () => {
    expect(slugSegment('Navy Blue')).toBe('navy_blue')
    expect(slugSegment('  Off-White  ')).toBe('off_white')
    expect(slugSegment('Red/Black')).toBe('red_black')
  })

  it('never starts a key with a digit', () => {
    // An unquoted field name may not begin with a digit.
    expect(slugSegment('3XL')).toBe('c3xl')
    expect(slugSegment('28')).toBe('c28')
  })

  it('only ever emits letters, digits and underscore', () => {
    for (const label of ['Navy Blue', '3XL', 'Red/Black', 'Café', '  ', '2-Tone']) {
      expect(slugSegment(label)).toMatch(/^[a-z_][a-z0-9_]*$/)
    }
  })
})

describe('variantKey', () => {
  it('round-trips through split', () => {
    const k = variantKey('Navy Blue', 'XL')
    expect(k).toBe('navy_blue__xl')
    expect(splitVariantKey(k)).toEqual({ color: 'navy_blue', size: 'xl' })
  })

  it('recovers the display label from a slug', () => {
    expect(labelForSlug(['Navy Blue', 'Black'], 'navy_blue')).toBe('Navy Blue')
  })

  it('enumerates the full matrix', () => {
    const keys = allVariantKeys(['Black', 'White'], LETTER)
    expect(keys).toHaveLength(8)
    expect(keys[0]).toBe('black__s')
    expect(new Set(keys).size).toBe(8)
  })

  it('addresses the stock map with literal FieldPath segments', () => {
    // A FieldPath, never a "stock.navy_blue__xl" string: segments are taken
    // literally, so no key the slugger produces can ever need escaping.
    const path = stockPath('navy_blue__xl')
    expect(path).toBeInstanceOf(FieldPath)
    expect(path.isEqual(new FieldPath('stock', 'navy_blue__xl'))).toBe(true)
  })
})

describe('resolvePrice', () => {
  const priced = {
    base: 45000,
    overrides: {
      black__xl: 52000, // exact combination
      navy_blue: 48000, // whole colour
      [sizeOverrideKey('XXL')]: 50000, // every colour in one size
    },
  }

  it('prefers an exact combination over everything', () => {
    expect(resolvePrice(priced, 'black', 'xl')).toBe(52000)
  })
  it('falls back to a colour override', () => {
    expect(resolvePrice(priced, 'navy_blue', 'm')).toBe(48000)
  })
  it('falls back to a size override', () => {
    expect(resolvePrice(priced, 'black', 'xxl')).toBe(50000)
  })
  it('falls back to the base price', () => {
    expect(resolvePrice(priced, 'black', 'm')).toBe(45000)
  })
  it('costs nothing to store when everything is one price', () => {
    expect(resolvePrice({ base: 45000 }, 'black', 'xl')).toBe(45000)
  })
})

describe('parseSizeShorthand', () => {
  it('parses the canonical fast-entry line', () => {
    const r = parseSizeShorthand('s2 m2 l2 xl2', LETTER)
    expect(r.quantities).toEqual({ s: 2, m: 2, l: 2, xl: 2 })
    expect(r.unknown).toEqual([])
    expect(totalQty(r.quantities)).toBe(8)
  })

  it('accepts the separators people actually type', () => {
    expect(parseSizeShorthand('s-2, m:3, l=4', LETTER).quantities).toEqual({
      s: 2,
      m: 3,
      l: 4,
    })
    expect(parseSizeShorthand('xl 5', LETTER).quantities).toEqual({ xl: 5 })
  })

  it('handles numeric sizes when a separator disambiguates them', () => {
    const r = parseSizeShorthand('28-2 30-4 32-1', WAIST)
    expect(r.quantities).toEqual({ c28: 2, c30: 4, c32: 1 })
  })

  it('refuses to guess at genuinely ambiguous numeric input', () => {
    // "302" could be size 30 qty 2, or size 3 qty 02. Flag it, never guess.
    const r = parseSizeShorthand('302', WAIST)
    expect(r.quantities).toEqual({})
    expect(r.unknown).toContain('302')
  })

  it('reports unknown sizes instead of silently dropping them', () => {
    const r = parseSizeShorthand('s2 xxl4', LETTER)
    expect(r.quantities).toEqual({ s: 2 })
    expect(r.unknown).toEqual(['xxl'])
  })

  it('adds up a size typed more than once', () => {
    expect(parseSizeShorthand('s2 m1 s3', LETTER).quantities).toEqual({ s: 5, m: 1 })
  })

  it('is case and whitespace insensitive', () => {
    expect(parseSizeShorthand('  S2   XL3  ', LETTER).quantities).toEqual({ s: 2, xl: 3 })
  })

  it('returns nothing for an empty line', () => {
    expect(parseSizeShorthand('', LETTER)).toEqual({ quantities: {}, unknown: [] })
  })
})
