/**
 * The line-draft state machine, shared by all three entry modes.
 *
 * All three write the SAME record: a colour, a rate, and a map of size -> qty.
 * The ledger expands that into one stock movement per size; the invoice prints
 * it as a single row. Switching modes mid-bill therefore loses nothing.
 */
import { useCallback, useMemo, useState } from 'react'
import type { Item, LineSize, OversellPolicy, Paise } from '../../data/schema'
import { slugSegment } from '../../lib/variants'

export interface DraftLine {
  item: Item
  colorLabel: string
  colorSlug: string
  sizes: LineSize[]
  rate: Paise
  totalQty: number
}

export interface SizeCell {
  label: string
  slug: string
  stock: number
  qty: number | undefined
  isActive: boolean
  isOut: boolean
  isOver: boolean
}

export interface UseLineDraft {
  item: Item | null
  colorLabel: string
  colorSlug: string
  rate: Paise
  qty: Record<string, number>
  activeSize: string
  allMode: boolean
  cells: SizeCell[]
  totalQty: number
  amount: Paise
  overSize: SizeCell | null
  canAdd: boolean

  pickItem: (item: Item, defaultRate: Paise) => void
  pickColor: (colorLabel: string, defaultRate: Paise) => void
  setActiveSize: (slug: string) => void
  setRate: (rate: Paise) => void
  pressDigit: (d: number) => void
  backspace: () => void
  toggleAllMode: () => void
  setQtyFor: (slug: string, qty: number | undefined) => void
  /** Puts the same quantity in every size that can take one. */
  fillAll: (qty: number | undefined) => void
  nextSize: () => void
  replaceQty: (next: Record<string, number>) => void
  clampOver: () => void
  dropOver: () => void
  reset: () => void
  clearItem: () => void
  build: () => DraftLine | null
}

export function useLineDraft(
  oversellPolicy: OversellPolicy,
  /** Purchases add stock, so nothing can be oversold. */
  direction: 'sale' | 'purchase' = 'sale',
  /**
   * Whether a digit jumps to the next size.
   *
   * Off by default. Advancing after ONE digit makes any two-digit quantity
   * impossible -- typing 10 lands 1 on this size and 0 on the next. The
   * "same for all sizes" box covers the common run instead, and anyone who
   * prefers the four-tap flow can switch this on in Settings.
   */
  autoAdvance = false,
): UseLineDraft {
  const [item, setItem] = useState<Item | null>(null)
  const [colorLabel, setColorLabel] = useState('')
  const [rate, setRate] = useState<Paise>(0)
  const [qty, setQty] = useState<Record<string, number>>({})
  const [activeSize, setActiveSize] = useState('')
  const [allMode, setAllMode] = useState(false)

  const colorSlug = colorLabel ? slugSegment(colorLabel) : ''
  const enforceStock = direction === 'sale' && oversellPolicy !== 'allow'

  const cells = useMemo<SizeCell[]>(() => {
    if (!item) return []
    return item.sizes.map((label) => {
      const slug = slugSegment(label)
      const stock = item.stock?.[`${colorSlug}__${slug}`] ?? 0
      const q = qty[slug]
      return {
        label,
        slug,
        stock,
        qty: q,
        isActive: activeSize === slug,
        // A size with no stock is a dead key on a sale -- the mistake cannot be made.
        isOut: direction === 'sale' && stock <= 0,
        isOver: direction === 'sale' && (q ?? 0) > stock,
      }
    })
  }, [item, colorSlug, qty, activeSize, direction])

  const totalQty = useMemo(
    () => Object.values(qty).reduce((a, b) => a + b, 0),
    [qty],
  )
  const amount = totalQty * rate
  const overSize = cells.find((c) => c.isOver) ?? null
  const canAdd = totalQty > 0 && (!enforceStock || !overSize)

  /**
   * Next size that can take a quantity. Deliberately does NOT wrap: after the
   * last size, focus stays put. Wrapping to the first size would mean the next
   * digit silently overwrites a quantity the user already typed.
   */
  const nextLive = useCallback(
    (from: number, list: SizeCell[], current: string): string => {
      for (let i = from; i < list.length; i++) {
        if (!list[i].isOut) return list[i].slug
      }
      return current
    },
    [],
  )

  const pickItem = useCallback((next: Item, defaultRate: Paise) => {
    setItem(next)
    setColorLabel(next.colors[0] ?? '')
    setRate(defaultRate)
    setQty({})
    setAllMode(false)
    setActiveSize(next.sizes[0] ? slugSegment(next.sizes[0]) : '')
  }, [])

  const pickColor = useCallback(
    (label: string, defaultRate: Paise) => {
      setColorLabel(label)
      setRate(defaultRate)
      setQty({})
      setAllMode(false)
      if (item?.sizes[0]) setActiveSize(slugSegment(item.sizes[0]))
    },
    [item],
  )

  /**
   * A digit fills the active size then advances to the next one that has stock.
   * Typing a second digit on the same size extends the number (2 then 4 -> 24)
   * only while that size is still active, which is what a fast typist expects.
   */
  const pressDigit = useCallback(
    (d: number) => {
      if (!item) return
      setQty((prev) => {
        const next = { ...prev }
        if (allMode) {
          for (const c of cells) if (!c.isOut) next[c.slug] = d
          return next
        }
        const cur = next[activeSize]
        next[activeSize] = cur === undefined || cur === 0 ? d : Number(`${cur}${d}`)
        return next
      })
      if (allMode) {
        setAllMode(false)
        return
      }
      if (!autoAdvance) return
      const i = cells.findIndex((c) => c.slug === activeSize)
      if (i >= 0) {
        const nextSlug = nextLive(i + 1, cells, activeSize)
        if (nextSlug !== activeSize) setActiveSize(nextSlug)
      }
    },
    [item, allMode, cells, activeSize, nextLive, autoAdvance],
  )

  const backspace = useCallback(() => {
    setQty((prev) => {
      const next = { ...prev }
      const cur = next[activeSize]
      if (cur !== undefined) {
        const trimmed = String(cur).slice(0, -1)
        if (trimmed) next[activeSize] = Number(trimmed)
        else delete next[activeSize]
        return next
      }
      // Nothing to delete here -- step back to the previous filled size.
      const i = cells.findIndex((c) => c.slug === activeSize)
      for (let j = i - 1; j >= 0; j--) {
        if (!cells[j].isOut) {
          delete next[cells[j].slug]
          setActiveSize(cells[j].slug)
          break
        }
      }
      return next
    })
  }, [activeSize, cells])

  const setQtyFor = useCallback((slug: string, value: number | undefined) => {
    setQty((prev) => {
      const next = { ...prev }
      if (value === undefined || value <= 0) delete next[slug]
      else next[slug] = value
      return next
    })
  }, [])

  /**
   * The common wholesale line: the same quantity across the whole run. Sizes
   * with no stock are left alone rather than being set up to fail validation.
   */
  const fillAll = useCallback(
    (value: number | undefined) => {
      setQty(() => {
        if (value === undefined || value <= 0) return {}
        const next: Record<string, number> = {}
        for (const c of cells) if (!c.isOut) next[c.slug] = value
        return next
      })
    },
    [cells],
  )

  /** Explicit move to the next size, for the pad's arrow key. */
  const nextSize = useCallback(() => {
    const i = cells.findIndex((c) => c.slug === activeSize)
    if (i >= 0) setActiveSize(nextLive(i + 1, cells, activeSize))
  }, [cells, activeSize, nextLive])

  const clampOver = useCallback(() => {
    if (!overSize) return
    setQtyFor(overSize.slug, overSize.stock > 0 ? overSize.stock : undefined)
  }, [overSize, setQtyFor])

  const dropOver = useCallback(() => {
    if (overSize) setQtyFor(overSize.slug, undefined)
  }, [overSize, setQtyFor])

  /** Back to the product picker, discarding the half-typed line. */
  const clearItem = useCallback(() => {
    setItem(null)
    setColorLabel('')
    setRate(0)
    setQty({})
    setAllMode(false)
    setActiveSize('')
  }, [])

  const reset = useCallback(() => {
    setQty({})
    setAllMode(false)
    if (item?.sizes[0]) setActiveSize(slugSegment(item.sizes[0]))
  }, [item])

  const build = useCallback((): DraftLine | null => {
    if (!item || totalQty === 0) return null
    const sizes: LineSize[] = cells
      .filter((c) => (c.qty ?? 0) > 0)
      .map((c) => ({ slug: c.slug, label: c.label, qty: c.qty as number }))
    return { item, colorLabel, colorSlug, sizes, rate, totalQty }
  }, [item, cells, colorLabel, colorSlug, rate, totalQty])

  return {
    item,
    colorLabel,
    colorSlug,
    rate,
    qty,
    activeSize,
    allMode,
    cells,
    totalQty,
    amount,
    overSize,
    canAdd,
    pickItem,
    pickColor,
    setActiveSize,
    setRate,
    pressDigit,
    backspace,
    toggleAllMode: () => setAllMode((v) => !v),
    setQtyFor,
    fillAll,
    nextSize,
    replaceQty: (next) => setQty(next),
    clampOver,
    dropOver,
    reset,
    clearItem,
    build,
  }
}
