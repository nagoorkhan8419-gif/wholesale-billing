/**
 * Item costs, kept in their own collection so access can be governed separately
 * from the item itself. See OrgConfig.managerCanReadCosts for the trade-off.
 */
import { collection, doc, onSnapshot, query, where, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { resolvePrice } from '../lib/variants'
import { touch } from './base'
import { COL } from './schema'
import type { ItemCost, Paise } from './schema'

export function watchItemCosts(cb: (costs: ItemCost[]) => void) {
  return onSnapshot(
    query(collection(db, COL.itemCosts), where('deleted', '==', false)),
    (snap) => cb(snap.docs.map((d) => d.data() as ItemCost)),
    // A manager whose org seals costs simply gets nothing; that is not an error.
    () => cb([]),
  )
}

export function saveItemCost(
  uid: string,
  itemId: string,
  purchasePrice: Paise,
  overrides: Record<string, Paise> = {},
) {
  const batch = writeBatch(db)
  batch.set(
    doc(db, COL.itemCosts, itemId),
    {
      id: itemId,
      itemId,
      purchasePrice,
      priceOverrides: overrides,
      lastPurchasePrice: purchasePrice,
      deleted: false,
      ...touch(uid),
    },
    { merge: true },
  )
  return batch.commit()
}

/**
 * Builds the per-variant cost resolver the sale batch needs.
 * Returns 0 for everything when costs are unreadable, and the caller marks the
 * COGS snapshot pending rather than recording a wrong margin.
 */
export function costResolver(costs: ItemCost[]) {
  const byItem = new Map(costs.map((c) => [c.itemId, c]))
  return (itemId: string, variantKey: string): Paise => {
    const cost = byItem.get(itemId)
    if (!cost) return 0
    const [colorSlug, sizeSlug] = variantKey.split('__')
    return resolvePrice(
      { base: cost.purchasePrice, overrides: cost.priceOverrides },
      colorSlug,
      sizeSlug ?? '',
    )
  }
}
