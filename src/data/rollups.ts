/**
 * Rollups keep the dashboard at a handful of document reads instead of a scan.
 *
 * Every money movement increments these in the same batch that writes the
 * business document, so they are always consistent with the ledgers -- and a
 * twelve-month profit chart costs twelve reads, not a year of invoices.
 */
import { collection, doc, getDocs, onSnapshot, query, where, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { monthKeyOf } from './base'
import { COL } from './schema'
import type { Expense, MonthlyRollup, Paise, PurchaseBill, SaleCogs, SaleInvoice } from './schema'

export function emptyMonth(monthKey: string): MonthlyRollup {
  return {
    id: `month-${monthKey}`,
    monthKey,
    salesTotal: 0,
    salesTaxable: 0,
    cogsTotal: 0,
    purchaseTotal: 0,
    expensesTotal: 0,
    paymentsIn: 0,
    paymentsOut: 0,
    invoiceCount: 0,
  }
}

/** The last `count` months, newest first. */
export function recentMonthKeys(count: number, from = new Date()): string[] {
  const keys: string[] = []
  for (let i = 0; i < count; i++) {
    const d = new Date(from.getFullYear(), from.getMonth() - i, 1)
    keys.push(monthKeyOf(d))
  }
  return keys
}

export function watchMonthlyRollups(
  monthKeys: string[],
  cb: (byMonth: Map<string, MonthlyRollup>) => void,
) {
  const ids = monthKeys.map((k) => `month-${k}`)
  if (ids.length === 0) return () => {}
  return onSnapshot(
    // A single 'in' query covers a year in one read set.
    query(collection(db, COL.rollups), where('id', 'in', ids.slice(0, 30))),
    (snap) => {
      const map = new Map<string, MonthlyRollup>()
      for (const key of monthKeys) map.set(key, emptyMonth(key))
      for (const d of snap.docs) {
        const r = d.data() as MonthlyRollup
        if (r.monthKey) map.set(r.monthKey, { ...emptyMonth(r.monthKey), ...r })
      }
      cb(map)
    },
    () => cb(new Map(monthKeys.map((k) => [k, emptyMonth(k)]))),
  )
}

/**
 * Revenue excluding GST, minus the cost of what was sold.
 *
 * Uses salesTaxable, NOT salesTotal: the grand total includes tax collected for
 * the government, and counting that as earnings overstates profit by the entire
 * tax amount. Falls back to salesTotal only for months rolled up before this
 * field existed, until Rebuild profit is run.
 */
export function grossProfit(r: MonthlyRollup): Paise {
  return (r.salesTaxable || r.salesTotal) - r.cogsTotal
}

/**
 * Net subtracts every expense, including the ones attached to a purchase bill.
 * Those are treated as period costs rather than loaded into item cost, so gross
 * profit alone would flatter -- both numbers are shown for that reason.
 */
export function netProfit(r: MonthlyRollup): Paise {
  return grossProfit(r) - r.expensesTotal
}

/** Margin against ex-GST revenue, so it is comparable across tax rates. */
export function marginPct(r: MonthlyRollup): number {
  const revenue = r.salesTaxable || r.salesTotal
  return revenue > 0 ? (grossProfit(r) / revenue) * 100 : 0
}

/**
 * Admin repair: recomputes every monthly rollup from the documents themselves.
 *
 * Needed after a manager bills while costs are sealed -- their COGS snapshot is
 * written as pending, so month profit under-reports until this runs. A full
 * scan, so it is a deliberate action rather than something automatic.
 */
export async function rebuildMonthlyRollups(
  costOf: (itemId: string, key: string) => Paise,
): Promise<number> {
  const [invoicesSnap, cogsSnap, purchasesSnap, expensesSnap] = await Promise.all([
    getDocs(query(collection(db, COL.saleInvoices), where('deleted', '==', false))),
    getDocs(collection(db, COL.saleCogs)),
    getDocs(query(collection(db, COL.purchaseBills), where('deleted', '==', false))),
    getDocs(query(collection(db, COL.expenses), where('deleted', '==', false))),
  ])

  const cogsByInvoice = new Map(
    cogsSnap.docs.map((d) => [d.id, d.data() as SaleCogs]),
  )
  const months = new Map<string, MonthlyRollup>()
  const get = (key: string) => {
    if (!months.has(key)) months.set(key, emptyMonth(key))
    return months.get(key) as MonthlyRollup
  }

  const cogsFixes: { id: string; cogsTotal: Paise }[] = []

  for (const d of invoicesSnap.docs) {
    const inv = d.data() as SaleInvoice
    if (inv.status === 'void') continue
    const m = get(inv.monthKey)
    m.salesTotal += inv.grandTotal
    m.salesTaxable += inv.subTotal
    m.paymentsIn += inv.amountPaid
    m.invoiceCount += 1

    const snapshot = cogsByInvoice.get(inv.id)
    if (snapshot && !snapshot.pending) {
      m.cogsTotal += snapshot.cogsTotal
    } else {
      // Recompute from current costs: the best available answer for a bill
      // whose author could not read cost at the time.
      let recomputed = 0
      for (const line of inv.lines) {
        for (const size of line.sizes) {
          recomputed += size.qty * costOf(line.itemId, `${line.colorSlug}__${size.slug}`)
        }
      }
      m.cogsTotal += recomputed
      cogsFixes.push({ id: inv.id, cogsTotal: recomputed })
    }
  }

  for (const d of purchasesSnap.docs) {
    const bill = d.data() as PurchaseBill
    if (bill.status === 'void') continue
    const m = get(bill.monthKey)
    m.purchaseTotal += bill.grandTotal
    m.paymentsOut += bill.amountPaid
  }

  for (const d of expensesSnap.docs) {
    const e = d.data() as Expense
    get(e.monthKey).expensesTotal += e.amount
  }

  const batch = writeBatch(db)
  for (const [key, rollup] of months) {
    batch.set(doc(db, COL.rollups, `month-${key}`), rollup)
  }
  for (const fix of cogsFixes) {
    batch.set(
      doc(db, COL.saleCogs, fix.id),
      { cogsTotal: fix.cogsTotal, pending: false },
      { merge: true },
    )
  }
  await batch.commit()
  return months.size
}
