import { describe, expect, it } from 'vitest'
import { checkPassword, isValidPhone, isValidPin, normalizePhone, nextSeriesPrefix } from './auth'

describe('normalizePhone', () => {
  it('treats the same number written differently as one account', () => {
    for (const written of ['7010392636', '+91 70103 92636', '070103 92636', '91-7010392636']) {
      expect(normalizePhone(written)).toBe('7010392636')
    }
  })
  it('accepts a ten-digit Indian number', () => {
    expect(isValidPhone('+91 70103 92636')).toBe(true)
    expect(isValidPhone('70103')).toBe(false)
  })
})

describe('isValidPin', () => {
  it('requires exactly the configured number of digits', () => {
    expect(isValidPin('123456', 6)).toBe(true)
    expect(isValidPin('12345', 6)).toBe(false)
    expect(isValidPin('12345a', 6)).toBe(false)
  })
})

describe('checkPassword', () => {
  it('requires real length, which is what resists guessing', () => {
    expect(checkPassword('short', 10).ok).toBe(false)
    expect(checkPassword('correct horse battery', 10).ok).toBe(true)
  })

  it('rejects digits alone, however long', () => {
    // A long number is still a PIN, and PINs are what we are moving away from.
    const r = checkPassword('98240112459824011245', 10)
    expect(r.ok).toBe(false)
    expect(r.problem).toMatch(/words/i)
  })

  it('rejects the obvious guesses', () => {
    expect(checkPassword('mypassword123', 10).ok).toBe(false)
    expect(checkPassword('StockBook2026!', 10).ok).toBe(false)
  })

  it('accepts a long memorable phrase', () => {
    expect(checkPassword('alleaf surat ring road 14', 10).ok).toBe(true)
  })
})

describe('nextSeriesPrefix', () => {
  it('hands out the next free letter so bill numbers never collide', () => {
    expect(nextSeriesPrefix([])).toBe('A')
    expect(nextSeriesPrefix(['A'])).toBe('B')
    expect(nextSeriesPrefix(['A', 'B', 'C'])).toBe('D')
  })
  it('ignores case when checking what is taken', () => {
    expect(nextSeriesPrefix(['a', 'b'])).toBe('C')
  })
})
