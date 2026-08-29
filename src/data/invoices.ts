/**
 * Sale invoices.
 *
 * One sale touches nine things and they are ALL written in a single writeBatch:
 * the invoice, a stock movement per line group, the per-variant stock counters,
 * the cost snapshot, the party ledger, the party balance, the cash account, the
 * daily and monthly rollups, and the user's invoice counter. Batches are atomic
 * and fully supported offline, so a half-recorded sale is impossible even if the
 * app is killed mid-write.
 *
 * Every counter moves by increment(), never assignment, so two devices billing
 * the same item offline both apply their delta on replay.
 */
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { computeAmounts, computeTotals, resolveTaxMode } from '../lib/gst'
import type { TaxContext } from '../lib/gst'
import { newId } from '../lib/ids'
import { resolvePrice, variantKey } from '../lib/variants'
import { dailyRollupId, formatSeriesNo, monthKeyOf, newDoc } from './base'
import { applyStockDeltas, writeMovement } from './items'
import { COL } from './schema'
import type {
  Item,
  LineGroup,
  LineSize,
  Paise,
  PaymentMode,
  SaleInvoice,
  User,
} from './schema'

/** One typed line: a product in one colour, across several sizes, at one rate. */
export interface InvoiceLineInput {
  item: Item
  colorSlug: string
  colorLabel: string
  sizes: LineSize[]
  /** Shared rate for the whole group. Split-rate entry produces several groups. */
  rate: Paise
}

export interface CreateInvoiceArgs {
  user: User
  party: { id: string; name: string; gstin: string; stateCode: string }
  lines: InvoiceLineInput[]
  amountPaid: Paise
  paymentMode: PaymentMode
  /** Where the money landed. Required when amountPaid > 0. */
  accountId: string
  notes?: string
  taxContext: Omit<TaxContext, 'partyStateCode'>
  /** Per-variant purchase cost, for the margin snapshot. */
  costOf: (itemId: string, key: string) => Paise
  /** False when the biller cannot read costs, so the snapshot is marked pending. */
  costsReadable: boolean
  date?: number
}

export interface CreateInvoiceResult {
  invoice: SaleInvoice
  /**
   * Resolves when the batch reaches the server. OFFLINE THIS NEVER RESOLVES --
   * that is documented Firestore behaviour, not a hang. Never await it to drive
   * the UI; the local cache already reflects the write. Await it only to show a
   * "synced" tick, and always attach a .catch so an offline promise cannot
   * surface as an unhandled rejection.
   */
  synced: Promise<void>
}

/** Turns a typed line into its printable group plus the stock deltas it causes. */
export function buildLine(
  input: InvoiceLineInput,
  taxMode: ReturnType<typeof resolveTaxMode>,
): { group: LineGroup; deltas: Record<string, number>; qty: number } {
  const sizes = input.sizes.filter((s) => s.qty > 0)
  const totalQty = sizes.reduce((sum, s) => sum + s.qty, 0)

  const amounts = computeAmounts(
    {
      qty: totalQty,
      rate: input.rate,
      gstRatePct: input.item.gstRatePct,
      priceInclusive: input.item.priceInclusive,
    },
    taxMode,
  )

  const deltas: Record<string, number> = {}
  for (const s of sizes) deltas[`${input.colorSlug}__${s.slug}`] = -s.qty

  return {
    qty: totalQty,
    deltas,
    group: {
      itemId: input.item.id,
      // Denormalized so a historical invoice never changes when the item is renamed.
      itemName: input.item.name,
      sku: input.item.sku,
      unit: input.item.unit,
      hsnSac: input.item.hsnSac,
      colorSlug: input.colorSlug,
      colorLabel: input.colorLabel,
      sizes,
      totalQty,
      rate: input.rate,
      gstRatePct: amounts.appliedRatePct,
      priceInclusive: input.item.priceInclusive,
      taxableAmount: amounts.taxableAmount,
      taxAmount: amounts.taxAmount,
      lineTotal: amounts.lineTotal,
    },
  }
}

export function createSaleInvoice(args: CreateInvoiceArgs): CreateInvoiceResult {
  const { user, party, amountPaid, paymentMode, costOf } = args
  if (args.lines.length === 0) throw new Error('An invoice needs at least one line')
  if (amountPaid > 0 && !args.accountId) {
    throw new Error('A payment needs an account to land in')
  }

  const uid = user.uid
  const date = args.date ?? Date.now()
  const monthKey = monthKeyOf(date)
  const taxMode = resolveTaxMode({ ...args.taxContext, partyStateCode: party.stateCode })

  const built = args.lines.map((l) => buildLine(l, taxMode))
  const lines = built.map((b) => b.group)
  if (built.every((b) => b.qty === 0)) throw new Error('Every line is empty')

  const totals = computeTotals(lines, taxMode, args.taxContext.roundOff)

  const invoiceId = newId()
  const invoice: SaleInvoice = {
    ...newDoc(uid, invoiceId),
    invoiceNo: formatSeriesNo(user.invoiceSeriesPrefix, user.nextInvoiceNo),
    partyId: party.id,
    partyName: party.name,
    partyGstin: party.gstin,
    placeOfSupplyState: party.stateCode || args.taxContext.orgStateCode,
    date,
    monthKey,
    lines,
    taxMode,
    ...totals,
    amountPaid,
    status: amountPaid >= totals.grandTotal ? 'settled' : 'open',
    notes: args.notes ?? '',
  }

  const batch = writeBatch(db)
  batch.set(doc(db, COL.saleInvoices, invoiceId), invoice)

  // One movement per line group; the per-combination detail rides in variantQtys.
  let cogsTotal = 0
  for (const { group, deltas } of built) {
    if (Object.keys(deltas).length === 0) continue
    writeMovement(batch, uid, {
      itemId: group.itemId,
      variantQtys: deltas,
      type: 'sale',
      refType: 'saleInvoice',
      refId: invoiceId,
      note: invoice.invoiceNo,
    })
    applyStockDeltas(batch, group.itemId, deltas)
    for (const s of group.sizes) {
      cogsTotal += s.qty * costOf(group.itemId, `${group.colorSlug}__${s.slug}`)
    }
  }

  /*
   * The margin snapshot lives in its own collection, not on the invoice.
   * Firestore rules do not require read permission to create a document, so a
   * manager's own billing action records the cost data they are not allowed to
   * see. Snapshotting also means a later cost edit cannot rewrite past profit.
   */
  batch.set(doc(db, COL.saleCogs, invoiceId), {
    id: invoiceId,
    invoiceId,
    monthKey,
    date,
    cogsTotal: args.costsReadable ? cogsTotal : 0,
    createdBy: uid,
    // An admin's Rebuild rollups fills these in; profit under-reports until then.
    pending: !args.costsReadable,
  })

  const ledgerId = newId()
  batch.set(doc(db, COL.ledgerEntries, ledgerId), {
    ...newDoc(uid, ledgerId),
    partyId: party.id,
    partyType: 'customer',
    type: 'invoice',
    amount: totals.grandTotal,
    date,
    refType: 'saleInvoice',
    refId: invoiceId,
    mode: '',
    note: invoice.invoiceNo,
  })

  if (amountPaid > 0) {
    const payId = newId()
    batch.set(doc(db, COL.ledgerEntries, payId), {
      ...newDoc(uid, payId),
      partyId: party.id,
      partyType: 'customer',
      type: 'payment_in',
      amount: -amountPaid,
      date,
      refType: 'saleInvoice',
      refId: invoiceId,
      mode: paymentMode,
      note: `Against ${invoice.invoiceNo}`,
    })

    // The money has to land somewhere: cash box, bank, or UPI.
    const txnId = newId()
    batch.set(doc(db, COL.accountTxns, txnId), {
      ...newDoc(uid, txnId),
      accountId: args.accountId,
      amount: amountPaid,
      type: 'receipt',
      partyId: party.id,
      refType: 'saleInvoice',
      refId: invoiceId,
      date,
      monthKey,
      note: invoice.invoiceNo,
    })
    batch.set(
      doc(db, COL.accountBalances, args.accountId),
      { id: args.accountId, accountId: args.accountId, balance: increment(amountPaid), updatedAt: Date.now() },
      { merge: true },
    )
  }

  // Balance lives apart from the party doc so rules can show a manager what a
  // customer owes while hiding what we owe suppliers.
  const owed = totals.grandTotal - amountPaid
  batch.set(
    doc(db, COL.partyBalances, party.id),
    {
      id: party.id,
      partyId: party.id,
      partyType: 'customer',
      balance: increment(owed),
      updatedAt: Date.now(),
    },
    { merge: true },
  )

  const dayId = dailyRollupId(new Date(date))
  batch.set(
    doc(db, COL.rollups, dayId),
    {
      id: dayId,
      date: dayId.replace('daily-', ''),
      salesTotal: increment(totals.grandTotal),
      paymentsIn: increment(amountPaid),
      invoiceCount: increment(1),
    },
    { merge: true },
  )

  // Keeps the profit card at one document read instead of a full scan.
  const monthId = `month-${monthKey}`
  batch.set(
    doc(db, COL.rollups, monthId),
    {
      id: monthId,
      monthKey,
      salesTotal: increment(totals.grandTotal),
      // Ex-GST, because this is the number profit is computed from.
      salesTaxable: increment(totals.subTotal),
      cogsTotal: increment(args.costsReadable ? cogsTotal : 0),
      paymentsIn: increment(amountPaid),
      invoiceCount: increment(1),
    },
    { merge: true },
  )

  // Advances this user's own series only -- no cross-device coordination needed.
  batch.update(doc(db, COL.users, uid), { nextInvoiceNo: increment(1) })

  return { invoice, synced: batch.commit() }
}

/** Prefills a line's rate from the product's override cascade. */
export function rateFor(item: Item, colorSlug: string, sizeSlug: string): Paise {
  return resolvePrice(
    { base: item.salePrice, overrides: item.priceOverrides },
    colorSlug,
    sizeSlug,
  )
}

export interface InvoiceScope {
  /** 'all' for an admin. Managers are limited by the org setting. */
  mode: 'all' | 'own' | 'window'
  uid: string
  windowDays: number
}

/**
 * Live invoice list, served from the local cache first.
 *
 * The scope is not cosmetic: Firestore rejects a query it cannot PROVE is
 * allowed, so a manager's query must carry the same constraint the security
 * rule checks. Querying everything and filtering client-side would simply be
 * denied, and the manager would see an empty app.
 */
export function watchInvoices(
  cb: (invoices: SaleInvoice[], fromCache: boolean) => void,
  scope: InvoiceScope = { mode: 'all', uid: '', windowDays: 0 },
  max = 200,
) {
  const constraints = [where('deleted', '==', false)]

  if (scope.mode === 'own') {
    constraints.push(where('createdBy', '==', scope.uid))
  } else if (scope.mode === 'window') {
    constraints.push(where('date', '>', Date.now() - scope.windowDays * 86_400_000))
  }

  const q = query(
    collection(db, COL.saleInvoices),
    ...constraints,
    orderBy('date', 'desc'),
    limit(max),
  )
  return onSnapshot(
    q,
    (snap) =>
      cb(
        snap.docs.map((d) => d.data() as SaleInvoice),
        snap.metadata.fromCache,
      ),
    // A denied read must not take the screen down; it means "not yours to see".
    () => cb([], true),
  )
}

export { variantKey }
