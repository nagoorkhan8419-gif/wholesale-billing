/**
 * Parties (customers and suppliers), their balances, and receipts.
 *
 * The balance deliberately does NOT live on the party document. Firestore rules
 * gate whole documents, so keeping it separate is the only way to let a manager
 * see what a CUSTOMER owes -- which they need, because they collect it -- while
 * hiding what we owe SUPPLIERS. `partyType` is denormalized onto the balance and
 * ledger docs so both the rule and the query can filter on it.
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
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { newId } from '../lib/ids'
import { monthKeyOf, newDoc, touch } from './base'
import { COL } from './schema'
import type {
  BaseDoc,
  LedgerEntry,
  Paise,
  Party,
  PartyBalance,
  PartyType,
  PaymentMode,
} from './schema'

export type PartyInput = Omit<Party, keyof BaseDoc> & { openingBalance?: Paise }

export function createParty(uid: string, input: PartyInput) {
  const id = newId()
  const { openingBalance = 0, ...fields } = input

  const batch = writeBatch(db)
  batch.set(doc(db, COL.parties, id), { ...newDoc(uid, id), ...fields })
  batch.set(doc(db, COL.partyBalances, id), {
    id,
    partyId: id,
    partyType: fields.type,
    balance: openingBalance,
    updatedAt: Date.now(),
  })

  if (openingBalance !== 0) {
    const entryId = newId()
    batch.set(doc(db, COL.ledgerEntries, entryId), {
      ...newDoc(uid, entryId),
      partyId: id,
      partyType: fields.type,
      type: 'adjustment',
      amount: openingBalance,
      date: Date.now(),
      refType: 'manual',
      refId: id,
      mode: '',
      note: 'Opening balance',
    })
  }

  return { id, synced: batch.commit() }
}

export function updateParty(uid: string, id: string, patch: Partial<PartyInput>) {
  const { openingBalance: _drop, ...safe } = patch as PartyInput
  const batch = writeBatch(db)
  batch.update(doc(db, COL.parties, id), { ...safe, ...touch(uid) })
  // The balance doc carries partyType for the rules, so keep it in step.
  if (patch.type) {
    batch.set(
      doc(db, COL.partyBalances, id),
      { partyType: patch.type, updatedAt: Date.now() },
      { merge: true },
    )
  }
  return batch.commit()
}

export function softDeleteParty(uid: string, id: string) {
  const batch = writeBatch(db)
  batch.update(doc(db, COL.parties, id), { deleted: true, ...touch(uid) })
  return batch.commit()
}

/**
 * A standalone receipt or payment, not tied to one invoice.
 *
 * This is the manager's most-used action after billing: collections happen on
 * random days, so it has to be a couple of taps. Money moves in three places at
 * once -- the party ledger, the party balance, and the account it lands in.
 */
export function recordPayment(args: {
  uid: string
  partyId: string
  partyType: PartyType
  amount: Paise
  direction: 'in' | 'out'
  accountId: string
  mode: PaymentMode
  note?: string
  date?: number
}) {
  const { uid, partyId, partyType, amount, direction, accountId } = args
  if (amount <= 0) throw new Error('Payment amount must be positive')
  if (!accountId) throw new Error('A payment needs an account')

  const date = args.date ?? Date.now()
  // Money in reduces what they owe us; money out reduces what we owe them.
  const ledgerDelta = direction === 'in' ? -amount : amount
  const accountDelta = direction === 'in' ? amount : -amount

  const batch = writeBatch(db)

  const entryId = newId()
  batch.set(doc(db, COL.ledgerEntries, entryId), {
    ...newDoc(uid, entryId),
    partyId,
    partyType,
    type: direction === 'in' ? 'payment_in' : 'payment_out',
    amount: ledgerDelta,
    date,
    refType: 'manual',
    refId: '',
    mode: args.mode,
    note: args.note ?? '',
  })

  batch.set(
    doc(db, COL.partyBalances, partyId),
    {
      id: partyId,
      partyId,
      partyType,
      balance: increment(ledgerDelta),
      updatedAt: Date.now(),
    },
    { merge: true },
  )

  const txnId = newId()
  batch.set(doc(db, COL.accountTxns, txnId), {
    ...newDoc(uid, txnId),
    accountId,
    amount: accountDelta,
    type: direction === 'in' ? 'receipt' : 'payment',
    partyId,
    refType: 'manual',
    refId: '',
    date,
    monthKey: monthKeyOf(date),
    note: args.note ?? '',
  })
  batch.set(
      doc(db, COL.accountBalances, accountId),
      { id: accountId, accountId: accountId, balance: increment(accountDelta), updatedAt: Date.now() },
      { merge: true },
    )

  const monthId = `month-${monthKeyOf(date)}`
  batch.set(
    doc(db, COL.rollups, monthId),
    {
      id: monthId,
      monthKey: monthKeyOf(date),
      ...(direction === 'in'
        ? { paymentsIn: increment(amount) }
        : { paymentsOut: increment(amount) }),
    },
    { merge: true },
  )

  return batch.commit()
}

export function watchParties(cb: (parties: Party[], fromCache: boolean) => void) {
  const q = query(
    collection(db, COL.parties),
    where('deleted', '==', false),
    orderBy('name'),
  )
  return onSnapshot(q, (snap) =>
    cb(
      snap.docs.map((d) => d.data() as Party),
      snap.metadata.fromCache,
    ),
  )
}

/**
 * Balances, optionally narrowed to customers.
 *
 * A manager MUST pass 'customer': the security rule can only permit the read if
 * the query itself proves it never asks for supplier rows.
 */
export function watchPartyBalances(
  cb: (balances: PartyBalance[]) => void,
  onlyType?: PartyType,
) {
  const base = collection(db, COL.partyBalances)
  const q = onlyType ? query(base, where('partyType', '==', onlyType)) : query(base)
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => d.data() as PartyBalance)))
}

/** One party's ledger, newest first. Cheap: a party has tens of rows, not thousands. */
export function watchPartyLedger(partyId: string, cb: (entries: LedgerEntry[]) => void) {
  return onSnapshot(
    query(
      collection(db, COL.ledgerEntries),
      where('partyId', '==', partyId),
      where('deleted', '==', false),
      orderBy('date', 'desc'),
    ),
    (snap) => cb(snap.docs.map((d) => d.data() as LedgerEntry)),
    () => cb([]),
  )
}

export const AGING_BUCKETS = ['0-30', '31-60', '61-90', '90+'] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]

export function bucketFor(dateMs: number, now = Date.now()): AgingBucket {
  const days = Math.floor((now - dateMs) / 86_400_000)
  if (days <= 30) return '0-30'
  if (days <= 60) return '31-60'
  if (days <= 90) return '61-90'
  return '90+'
}

export type Aging = Record<AgingBucket, Paise>

export function emptyAging(): Aging {
  return { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }
}

/**
 * Ages an outstanding amount by walking the ledger oldest-first and letting
 * receipts settle the oldest debts (FIFO) -- which is how a shopkeeper actually
 * reads a pending list.
 */
export function ageEntries(entries: LedgerEntry[], now = Date.now()): Aging {
  const debits: { date: number; open: Paise }[] = []
  let credit = 0

  for (const e of [...entries].sort((a, b) => a.date - b.date)) {
    if (e.deleted) continue
    if (e.amount > 0) debits.push({ date: e.date, open: e.amount })
    else credit += -e.amount
  }

  for (const debit of debits) {
    if (credit <= 0) break
    const applied = Math.min(credit, debit.open)
    debit.open -= applied
    credit -= applied
  }

  const out = emptyAging()
  for (const debit of debits) {
    if (debit.open > 0) out[bucketFor(debit.date, now)] += debit.open
  }
  return out
}

export async function agingForParty(partyId: string, now = Date.now()): Promise<Aging> {
  const snap = await getDocs(
    query(
      collection(db, COL.ledgerEntries),
      where('partyId', '==', partyId),
      where('deleted', '==', false),
      orderBy('date'),
    ),
  )
  return ageEntries(
    snap.docs.map((d) => d.data() as LedgerEntry),
    now,
  )
}
