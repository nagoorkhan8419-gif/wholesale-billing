/**
 * Purchase bills -- the mirror of a sale.
 *
 * Same skeleton, opposite direction: stock comes IN, we owe the supplier rather
 * than them owing us, and money leaves an account instead of entering one. The
 * word on the rate changes too: "cost" here, "rate" when selling.
 *
 * Recording a purchase also updates itemCosts, which is what later sales
 * snapshot for their margin. That collection is write-allowed and read-denied
 * for managers, so a manager can receive stock without ever reading cost back.
 */
import { collection, doc, increment, limit, onSnapshot, orderBy, query, where, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { computeAmounts, computeTotals, resolveTaxMode } from '../lib/gst'
import type { TaxContext } from '../lib/gst'
import { newId } from '../lib/ids'
import { dailyRollupId, formatSeriesNo, monthKeyOf, newDoc } from './base'
import { applyStockDeltas, writeMovement } from './items'
import { COL } from './schema'
import type { Item, LineGroup, LineSize, Paise, PaymentMode, PurchaseBill, User } from './schema'

export interface PurchaseLineInput {
  item: Item
  colorSlug: string
  colorLabel: string
  sizes: LineSize[]
  /** Cost per piece, not sale rate. */
  rate: Paise
}

export interface CreatePurchaseArgs {
  user: User
  party: { id: string; name: string; gstin: string; stateCode: string }
  lines: PurchaseLineInput[]
  supplierBillNo: string
  amountPaid: Paise
  paymentMode: PaymentMode
  accountId: string
  notes?: string
  taxContext: Omit<TaxContext, 'partyStateCode'>
  date?: number
}

export function createPurchaseBill(args: CreatePurchaseArgs) {
  const { user, party, amountPaid } = args
  if (args.lines.length === 0) throw new Error('A purchase bill needs at least one line')
  if (amountPaid > 0 && !args.accountId) {
    throw new Error('A payment needs an account to come out of')
  }

  const uid = user.uid
  const date = args.date ?? Date.now()
  const monthKey = monthKeyOf(date)
  const taxMode = resolveTaxMode({ ...args.taxContext, partyStateCode: party.stateCode })

  const built = args.lines.map((input) => {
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
    // Positive: stock is coming in.
    for (const s of sizes) deltas[`${input.colorSlug}__${s.slug}`] = s.qty

    const group: LineGroup = {
      itemId: input.item.id,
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
    }
    return { group, deltas }
  })

  const lines = built.map((b) => b.group)
  const totals = computeTotals(lines, taxMode, args.taxContext.roundOff)

  const billId = newId()
  const bill: PurchaseBill = {
    ...newDoc(uid, billId),
    billNo: formatSeriesNo(`P${user.invoiceSeriesPrefix}`, user.nextBillNo),
    supplierBillNo: args.supplierBillNo,
    partyId: party.id,
    partyName: party.name,
    partyGstin: party.gstin,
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
  batch.set(doc(db, COL.purchaseBills, billId), bill)

  for (const { group, deltas } of built) {
    if (Object.keys(deltas).length === 0) continue
    writeMovement(batch, uid, {
      itemId: group.itemId,
      variantQtys: deltas,
      type: 'purchase',
      refType: 'purchaseBill',
      refId: billId,
      note: bill.billNo,
    })
    applyStockDeltas(batch, group.itemId, deltas)

    /*
     * What later sales snapshot as COGS -- stored EX-GST.
     *
     * The rate typed may include tax (pricesIncludeTax), and input GST is
     * reclaimed rather than borne, so the real cost of the goods is the taxable
     * value per piece. Storing the typed rate instead would understate margin
     * on every sale by the input tax.
     */
    const exTaxUnitCost =
      group.totalQty > 0 ? Math.round(group.taxableAmount / group.totalQty) : group.rate

    batch.set(
      doc(db, COL.itemCosts, group.itemId),
      {
        id: group.itemId,
        itemId: group.itemId,
        purchasePrice: exTaxUnitCost,
        lastPurchasePrice: exTaxUnitCost,
        updatedAt: Date.now(),
        createdBy: uid,
        deleted: false,
      },
      { merge: true },
    )
  }

  const owed = totals.grandTotal - amountPaid
  const ledgerId = newId()
  batch.set(doc(db, COL.ledgerEntries, ledgerId), {
    ...newDoc(uid, ledgerId),
    partyId: party.id,
    partyType: 'supplier',
    type: 'bill',
    // Negative: a supplier balance runs the other way to a customer's.
    amount: -totals.grandTotal,
    date,
    refType: 'purchaseBill',
    refId: billId,
    mode: '',
    note: bill.billNo,
  })

  if (amountPaid > 0) {
    const payId = newId()
    batch.set(doc(db, COL.ledgerEntries, payId), {
      ...newDoc(uid, payId),
      partyId: party.id,
      partyType: 'supplier',
      type: 'payment_out',
      amount: amountPaid,
      date,
      refType: 'purchaseBill',
      refId: billId,
      mode: args.paymentMode,
      note: `Against ${bill.billNo}`,
    })

    const txnId = newId()
    batch.set(doc(db, COL.accountTxns, txnId), {
      ...newDoc(uid, txnId),
      accountId: args.accountId,
      amount: -amountPaid,
      type: 'payment',
      partyId: party.id,
      refType: 'purchaseBill',
      refId: billId,
      date,
      monthKey,
      note: bill.billNo,
    })
    batch.set(
      doc(db, COL.accountBalances, args.accountId),
      { id: args.accountId, accountId: args.accountId, balance: increment(-amountPaid), updatedAt: Date.now() },
      { merge: true },
    )
  }

  batch.set(
    doc(db, COL.partyBalances, party.id),
    {
      id: party.id,
      partyId: party.id,
      partyType: 'supplier',
      balance: increment(-owed),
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
      purchaseTotal: increment(totals.grandTotal),
      paymentsOut: increment(amountPaid),
    },
    { merge: true },
  )

  const monthId = `month-${monthKey}`
  batch.set(
    doc(db, COL.rollups, monthId),
    {
      id: monthId,
      monthKey,
      purchaseTotal: increment(totals.grandTotal),
      paymentsOut: increment(amountPaid),
    },
    { merge: true },
  )

  batch.update(doc(db, COL.users, uid), { nextBillNo: increment(1) })

  return { bill, synced: batch.commit() }
}

/** ownUid limits the query to that user's own bills, matching the rule. */
export function watchPurchaseBills(
  cb: (bills: PurchaseBill[], fromCache: boolean) => void,
  ownUid?: string,
  max = 200,
) {
  const constraints = [where('deleted', '==', false)]
  if (ownUid) constraints.push(where('createdBy', '==', ownUid))

  const q = query(
    collection(db, COL.purchaseBills),
    ...constraints,
    orderBy('date', 'desc'),
    limit(max),
  )
  return onSnapshot(
    q,
    (snap) =>
      cb(
        snap.docs.map((d) => d.data() as PurchaseBill),
        snap.metadata.fromCache,
      ),
    () => cb([], true),
  )
}
