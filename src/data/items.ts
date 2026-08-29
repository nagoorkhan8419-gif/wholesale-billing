/**
 * Products and their colour x size stock matrix.
 *
 * The `stock` map on each item doc is a CACHE. The append-only stockMovements
 * ledger is the truth. Deriving quantities from the ledger on every read would
 * be correct but would burn the daily read quota, so we keep both and reconcile
 * on demand via recountFromLedger.
 */
import {
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  where,
  writeBatch,
  type FieldPath,
  type WriteBatch,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { newId } from '../lib/ids'
import { allVariantKeys, stockPath, variantKey } from '../lib/variants'
import { newDoc, touch } from './base'
import { COL } from './schema'
import type { BaseDoc, Item, MovementType, Paise, StockMovement } from './schema'

export type ItemInput = Omit<Item, keyof BaseDoc | 'stock' | 'stockOnHand'> & {
  /** variantKey -> opening quantity. */
  openingStock?: Record<string, number>
}

/**
 * Applies a set of per-variant deltas to one item in a single update.
 *
 * Uses FieldPath segments rather than "stock.navy_blue__xl" strings: segments
 * are taken literally, so no colour label can ever produce a path that needs
 * escaping. Firestore allows up to 500 transforms per document per commit,
 * which is far above any realistic product's variant count.
 */
export function applyStockDeltas(
  batch: WriteBatch,
  itemId: string,
  deltas: Record<string, number>,
): number {
  const entries = Object.entries(deltas).filter(([, qty]) => qty !== 0)
  if (entries.length === 0) return 0

  const total = entries.reduce((sum, [, qty]) => sum + qty, 0)
  const args: unknown[] = []
  for (const [key, qty] of entries) args.push(stockPath(key), increment(qty))
  args.push('stockOnHand', increment(total), 'updatedAt', Date.now())

  batch.update(
    doc(db, COL.items, itemId),
    args[0] as string | FieldPath,
    args[1],
    ...args.slice(2),
  )
  return total
}

/** Records one movement per line group; the per-combination detail is in the map. */
export function writeMovement(
  batch: WriteBatch,
  uid: string,
  movement: {
    itemId: string
    variantQtys: Record<string, number>
    type: MovementType
    refType: StockMovement['refType']
    refId: string
    note: string
  },
): void {
  const id = newId()
  const totalQty = Object.values(movement.variantQtys).reduce((a, b) => a + b, 0)
  batch.set(doc(db, COL.stockMovements, id), {
    ...newDoc(uid, id),
    ...movement,
    totalQty,
  })
}

export function createItem(uid: string, input: ItemInput) {
  const id = newId()
  const { openingStock = {}, ...fields } = input

  // Every combination starts at zero so the matrix renders without gaps.
  const stock: Record<string, number> = {}
  for (const key of allVariantKeys(fields.colors, fields.sizes)) stock[key] = 0
  for (const [key, qty] of Object.entries(openingStock)) stock[key] = qty

  const stockOnHand = Object.values(stock).reduce((a, b) => a + b, 0)

  const batch = writeBatch(db)
  batch.set(doc(db, COL.items, id), { ...newDoc(uid, id), ...fields, stock, stockOnHand })

  const opening = Object.fromEntries(
    Object.entries(openingStock).filter(([, qty]) => qty !== 0),
  )
  if (Object.keys(opening).length > 0) {
    writeMovement(batch, uid, {
      itemId: id,
      variantQtys: opening,
      type: 'opening',
      refType: 'manual',
      refId: id,
      note: 'Opening stock',
    })
  }

  return { id, synced: batch.commit() }
}

/**
 * Master-data edits are field-level last-write-wins, which is fine for a name
 * or a price. Never route a stock quantity through here.
 */
export function updateItem(uid: string, id: string, patch: Partial<ItemInput>) {
  const { openingStock: _drop, ...safe } = patch as ItemInput
  const batch = writeBatch(db)
  batch.update(doc(db, COL.items, id), { ...safe, ...touch(uid) })
  return batch.commit()
}

/**
 * Adds colours or sizes to an existing product, seeding the new combinations at
 * zero. Existing quantities are untouched -- this only ever widens the matrix.
 */
export function extendMatrix(
  uid: string,
  item: Item,
  colors: string[],
  sizes: string[],
) {
  const nextColors = [...new Set([...item.colors, ...colors])]
  const nextSizes = [...new Set([...item.sizes, ...sizes])]

  const seed: Record<string, unknown> = {}
  for (const key of allVariantKeys(nextColors, nextSizes)) {
    if (item.stock[key] === undefined) seed[`stock.${key}`] = 0
  }

  const batch = writeBatch(db)
  batch.update(doc(db, COL.items, item.id), {
    colors: nextColors,
    sizes: nextSizes,
    ...seed,
    ...touch(uid),
  })
  return batch.commit()
}

export function softDeleteItem(uid: string, id: string) {
  const batch = writeBatch(db)
  batch.update(doc(db, COL.items, id), { deleted: true, ...touch(uid) })
  return batch.commit()
}

/** Manual correction. Records the reason in the ledger rather than overwriting. */
export function adjustStock(
  uid: string,
  itemId: string,
  deltas: Record<string, number>,
  note: string,
) {
  const batch = writeBatch(db)
  writeMovement(batch, uid, {
    itemId,
    variantQtys: deltas,
    type: 'adjustment',
    refType: 'manual',
    refId: '',
    note,
  })
  applyStockDeltas(batch, itemId, deltas)
  return batch.commit()
}

export function watchItems(cb: (items: Item[], fromCache: boolean) => void) {
  const q = query(
    collection(db, COL.items),
    where('deleted', '==', false),
    orderBy('name'),
  )
  return onSnapshot(q, (snap) =>
    cb(
      snap.docs.map((d) => d.data() as Item),
      snap.metadata.fromCache,
    ),
  )
}

export interface StockDrift {
  itemId: string
  itemName: string
  variantKey: string
  was: number
  now: number
}

/**
 * Admin repair tool: replays the whole movement ledger and rewrites each item's
 * cached matrix to match. This is what makes the cached counters safe -- if
 * drift ever happens, the ledger wins.
 */
export async function recountFromLedger(): Promise<StockDrift[]> {
  const [itemsSnap, movesSnap] = await Promise.all([
    getDocs(query(collection(db, COL.items), where('deleted', '==', false))),
    getDocs(collection(db, COL.stockMovements)),
  ])

  const derived = new Map<string, Record<string, number>>()
  for (const d of movesSnap.docs) {
    const m = d.data() as StockMovement
    if (m.deleted) continue
    const perItem = derived.get(m.itemId) ?? {}
    for (const [key, qty] of Object.entries(m.variantQtys ?? {})) {
      perItem[key] = (perItem[key] ?? 0) + qty
    }
    derived.set(m.itemId, perItem)
  }

  const drift: StockDrift[] = []
  const batch = writeBatch(db)

  for (const d of itemsSnap.docs) {
    const item = d.data() as Item
    const truth = derived.get(item.id) ?? {}
    // Union of both sides, so a key present in only one is still compared.
    const keys = new Set([...Object.keys(item.stock ?? {}), ...Object.keys(truth)])

    const rebuilt: Record<string, number> = {}
    let changed = false
    for (const key of keys) {
      const was = item.stock?.[key] ?? 0
      const now = truth[key] ?? 0
      rebuilt[key] = now
      if (was !== now) {
        drift.push({ itemId: item.id, itemName: item.name, variantKey: key, was, now })
        changed = true
      }
    }

    if (changed) {
      // The one place counters are assigned rather than incremented -- and only
      // because what we assign IS the ledger.
      batch.update(doc(db, COL.items, item.id), {
        stock: rebuilt,
        stockOnHand: Object.values(rebuilt).reduce((a, b) => a + b, 0),
      })
    }
  }

  if (drift.length) await batch.commit()
  return drift
}

/** Combinations at or below the reorder level, computed in memory. */
export function lowStock(items: Item[]): StockDrift[] {
  const out: StockDrift[] = []
  for (const item of items) {
    if (item.reorderLevel <= 0) continue
    for (const [key, qty] of Object.entries(item.stock ?? {})) {
      if (qty <= item.reorderLevel) {
        out.push({ itemId: item.id, itemName: item.name, variantKey: key, was: qty, now: qty })
      }
    }
  }
  return out
}

/** Stock value at cost. Admin-only -- costs live in a collection managers cannot read. */
export function stockValue(
  items: Item[],
  costOf: (itemId: string, key: string) => Paise,
): Paise {
  let total = 0
  for (const item of items) {
    for (const [key, qty] of Object.entries(item.stock ?? {})) {
      if (qty > 0) total += qty * costOf(item.id, key)
    }
  }
  return total
}

export { variantKey }
