/**
 * The write step. Everything before this was a dry run.
 *
 * Two rules make a re-import safe:
 *
 *  1. Every entity has a NATURAL KEY (a product's SKU, a party's phone), so a
 *     second import of the same sheet updates the same document instead of
 *     creating a twin.
 *  2. Ledger rows get DETERMINISTIC ids derived from that key. Before writing,
 *     we check which already exist and skip them -- so their stock and balance
 *     increments are never issued twice. That is what makes a half-failed
 *     import safe to simply run again.
 */
import { doc, getDocs, query, where, documentId, collection, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { newDoc } from '../../data/base'
import { COL } from '../../data/schema'
import type { Item, Paise, Party, PartyBalance } from '../../data/schema'
import { allVariantKeys, slugSegment, variantKey } from '../variants'
import { normalizeName } from './validate'
import type { ParsedPartyRow, ParsedProductRow } from './types'

/** FNV-1a. Not cryptographic -- just a stable id from a stable key. */
function stableId(prefix: string, key: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  // Two passes so short keys still spread across the id space.
  let h2 = 0x01000193
  for (let i = key.length - 1; i >= 0; i--) {
    h2 ^= key.charCodeAt(i)
    h2 = Math.imul(h2, 0x811c9dc5) >>> 0
  }
  return `${prefix}_${h.toString(36)}${h2.toString(36)}`
}

/** Firestore 'in' queries take at most 30 values. */
async function existingIds(collectionName: string, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  for (let i = 0; i < ids.length; i += 30) {
    const slice = ids.slice(i, i + 30)
    const snap = await getDocs(
      query(collection(db, collectionName), where(documentId(), 'in', slice)),
    )
    for (const d of snap.docs) found.add(d.id)
  }
  return found
}

export interface CommitProgress {
  done: number
  total: number
}

export interface ProductPlan {
  key: string
  name: string
  sku: string
  colors: string[]
  sizes: string[]
  stock: Record<string, number>
  cost: Paise
  rate: Paise
  hsn: string
  gstPct: number
  existingId: string | null
}

/** Groups flat colour/size rows into one plan per product. */
export function planProducts(
  rows: ParsedProductRow[],
  existing: Item[],
): ProductPlan[] {
  const bySku = new Map(existing.filter((i) => i.sku).map((i) => [i.sku.toLowerCase(), i]))
  const byName = new Map(existing.map((i) => [normalizeName(i.name), i]))
  const plans = new Map<string, ProductPlan>()

  for (const row of rows) {
    // SKU is the natural key when present; a normalized name is the fallback.
    const key = row.sku ? `sku:${row.sku.toLowerCase()}` : `name:${normalizeName(row.product)}`
    const match = row.sku ? bySku.get(row.sku.toLowerCase()) : byName.get(normalizeName(row.product))

    let plan = plans.get(key)
    if (!plan) {
      plan = {
        key,
        name: row.product,
        sku: row.sku,
        colors: match ? [...match.colors] : [],
        sizes: match ? [...match.sizes] : [],
        stock: {},
        cost: row.cost,
        rate: row.rate,
        hsn: row.hsn,
        gstPct: row.gstPct,
        existingId: match?.id ?? null,
      }
      plans.set(key, plan)
    }

    if (!plan.colors.some((c) => slugSegment(c) === slugSegment(row.color))) {
      plan.colors.push(row.color)
    }
    if (!plan.sizes.some((s) => slugSegment(s) === slugSegment(row.size))) {
      plan.sizes.push(row.size)
    }
    // Duplicate combinations add up, which is what the row-check warned about.
    const vk = variantKey(row.color, row.size)
    plan.stock[vk] = (plan.stock[vk] ?? 0) + row.qty
    if (row.rate > 0) plan.rate = row.rate
    if (row.cost > 0) plan.cost = row.cost
    if (row.hsn) plan.hsn = row.hsn
    if (row.gstPct) plan.gstPct = row.gstPct
  }

  return [...plans.values()]
}

export async function commitProducts(
  uid: string,
  plans: ProductPlan[],
  opts: { pricesIncludeTax: boolean },
  onProgress?: (p: CommitProgress) => void,
): Promise<{ created: number; updated: number; skipped: number }> {
  let created = 0
  let updated = 0
  let skipped = 0

  // Which opening-stock movements have already landed from a previous run.
  const movementIds = plans.map((p) => stableId('imp', `openingStock:${p.key}`))
  const already = await existingIds(COL.stockMovements, movementIds)

  const CHUNK = 60
  for (let i = 0; i < plans.length; i += CHUNK) {
    const chunk = plans.slice(i, i + CHUNK)
    const batch = writeBatch(db)

    for (const plan of chunk) {
      const movementId = stableId('imp', `openingStock:${plan.key}`)
      const alreadyPosted = already.has(movementId)
      const itemId = plan.existingId ?? stableId('imp', `item:${plan.key}`)

      const stock: Record<string, number> = {}
      for (const key of allVariantKeys(plan.colors, plan.sizes)) stock[key] = 0
      for (const [key, qty] of Object.entries(plan.stock)) stock[key] = qty

      if (plan.existingId) {
        // Widen the matrix and refresh master fields; never touch live quantities
        // on a re-import, because the stock has moved on since.
        batch.update(doc(db, COL.items, plan.existingId), {
          colors: plan.colors,
          sizes: plan.sizes,
          salePrice: plan.rate,
          hsnSac: plan.hsn,
          gstRatePct: plan.gstPct,
          updatedAt: Date.now(),
        })
        updated++
      } else {
        batch.set(doc(db, COL.items, itemId), {
          ...newDoc(uid, itemId),
          sku: plan.sku || slugSegment(plan.name).toUpperCase().slice(0, 12),
          name: plan.name,
          unit: 'pcs',
          barcode: '',
          hsnSac: plan.hsn,
          gstRatePct: plan.gstPct,
          priceInclusive: opts.pricesIncludeTax,
          colors: plan.colors,
          sizes: plan.sizes,
          sizePresetName: '',
          salePrice: plan.rate,
          priceOverrides: {},
          stock: alreadyPosted ? {} : stock,
          stockOnHand: alreadyPosted
            ? 0
            : Object.values(stock).reduce((a, b) => a + b, 0),
          reorderLevel: 0,
        })
        created++
      }

      if (alreadyPosted) {
        skipped++
      } else {
        const qtys = Object.fromEntries(
          Object.entries(plan.stock).filter(([, q]) => q !== 0),
        )
        if (Object.keys(qtys).length > 0) {
          batch.set(doc(db, COL.stockMovements, movementId), {
            ...newDoc(uid, movementId),
            itemId,
            variantQtys: qtys,
            totalQty: Object.values(qtys).reduce((a, b) => a + b, 0),
            type: 'import',
            refType: 'import',
            refId: plan.key,
            note: 'Opening stock from sheet',
          })
        }
      }

      if (plan.cost > 0) {
        batch.set(
          doc(db, COL.itemCosts, itemId),
          {
            id: itemId,
            itemId,
            purchasePrice: plan.cost,
            lastPurchasePrice: plan.cost,
            priceOverrides: {},
            deleted: false,
            updatedAt: Date.now(),
            createdBy: uid,
          },
          { merge: true },
        )
      }
    }

    await batch.commit()
    onProgress?.({ done: Math.min(i + CHUNK, plans.length), total: plans.length })
  }

  return { created, updated, skipped }
}

export async function commitParties(
  uid: string,
  rows: ParsedPartyRow[],
  existing: Party[],
  balances: PartyBalance[],
  onProgress?: (p: CommitProgress) => void,
): Promise<{ created: number; updated: number; skipped: number }> {
  const byPhone = new Map(existing.filter((p) => p.phone).map((p) => [p.phone.replace(/\D/g, ''), p]))
  const byName = new Map(existing.map((p) => [normalizeName(p.name), p]))
  const balanceOf = new Map(balances.map((b) => [b.partyId, b.balance]))

  let created = 0
  let updated = 0
  let skipped = 0

  const keyFor = (row: ParsedPartyRow) =>
    row.phone ? `phone:${row.phone}` : `name:${normalizeName(row.name)}`
  const ledgerIds = rows.map((r) => stableId('imp', `openingBalance:${keyFor(r)}`))
  const already = await existingIds(COL.ledgerEntries, ledgerIds)

  const CHUNK = 60
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK)
    const batch = writeBatch(db)

    for (const row of chunk) {
      const key = keyFor(row)
      const match = row.phone ? byPhone.get(row.phone) : byName.get(normalizeName(row.name))
      const partyId = match?.id ?? stableId('imp', `party:${key}`)
      const ledgerId = stableId('imp', `openingBalance:${key}`)
      const alreadyPosted = already.has(ledgerId)

      const fields = {
        type: row.partyType,
        name: row.name,
        phone: row.phone,
        email: '',
        gstin: row.gstin,
        stateCode: '',
        billingAddress: row.address,
        notes: '',
      }

      if (match) {
        batch.update(doc(db, COL.parties, match.id), { ...fields, updatedAt: Date.now() })
        updated++
      } else {
        batch.set(doc(db, COL.parties, partyId), { ...newDoc(uid, partyId), ...fields })
        created++
      }

      if (alreadyPosted || row.openingBalance === 0) {
        if (alreadyPosted) skipped++
        // Still make sure a balance document exists for a brand-new party.
        if (!match) {
          batch.set(
            doc(db, COL.partyBalances, partyId),
            {
              id: partyId,
              partyId,
              partyType: row.partyType,
              balance: balanceOf.get(partyId) ?? 0,
              updatedAt: Date.now(),
            },
            { merge: true },
          )
        }
        continue
      }

      // A supplier's opening balance runs the other way to a customer's.
      const signed = row.partyType === 'supplier' ? -row.openingBalance : row.openingBalance

      batch.set(doc(db, COL.ledgerEntries, ledgerId), {
        ...newDoc(uid, ledgerId),
        partyId,
        partyType: row.partyType,
        type: 'adjustment',
        amount: signed,
        date: Date.now(),
        refType: 'import',
        refId: key,
        mode: '',
        note: 'Opening balance from sheet',
      })

      batch.set(
        doc(db, COL.partyBalances, partyId),
        {
          id: partyId,
          partyId,
          partyType: row.partyType,
          balance: (balanceOf.get(partyId) ?? 0) + signed,
          updatedAt: Date.now(),
        },
        { merge: true },
      )
    }

    await batch.commit()
    onProgress?.({ done: Math.min(i + CHUNK, rows.length), total: rows.length })
  }

  return { created, updated, skipped }
}
