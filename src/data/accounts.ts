/**
 * Accounts: where the money actually sits.
 *
 * `balance` is an increment()-only cache; the append-only accountTxns collection
 * is the truth. Every money movement in the app posts one signed row per account
 * it touches, in the same batch as the business document that caused it.
 *
 * Full double-entry is deliberately not used: at this scale it buys audit
 * symmetry nobody needs, and the pairing already exists structurally -- every
 * row carries the refId of the invoice, bill, expense or transfer behind it.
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
import type { Account, AccountBalance, AccountKind, AccountTxn, BaseDoc, Paise } from './schema'

export type AccountInput = Omit<Account, keyof BaseDoc> & {
  openingBalance?: Paise
}

export function createAccount(uid: string, input: AccountInput) {
  const id = newId()
  const { openingBalance = 0, ...fields } = input

  const batch = writeBatch(db)
  batch.set(doc(db, COL.accounts, id), { ...newDoc(uid, id), ...fields })
  batch.set(doc(db, COL.accountBalances, id), {
    id,
    accountId: id,
    balance: openingBalance,
    updatedAt: Date.now(),
  })

  if (openingBalance !== 0) {
    const txnId = newId()
    batch.set(doc(db, COL.accountTxns, txnId), {
      ...newDoc(uid, txnId),
      accountId: id,
      amount: openingBalance,
      type: 'opening',
      partyId: '',
      refType: 'manual',
      refId: id,
      date: Date.now(),
      monthKey: monthKeyOf(),
      note: 'Opening balance',
    })
  }

  return { id, synced: batch.commit() }
}

export function updateAccount(uid: string, id: string, patch: Partial<AccountInput>) {
  const { openingBalance: _drop, ...safe } = patch as AccountInput
  const batch = writeBatch(db)
  batch.update(doc(db, COL.accounts, id), { ...safe, ...touch(uid) })
  return batch.commit()
}

/**
 * Moves money between two accounts. Both rows share one refId, which is what
 * makes the pair recognisable as a single event without a journal table.
 */
export function transfer(args: {
  uid: string
  fromAccountId: string
  toAccountId: string
  amount: Paise
  note?: string
  date?: number
}) {
  const { uid, fromAccountId, toAccountId, amount } = args
  if (amount <= 0) throw new Error('Transfer amount must be positive')
  if (fromAccountId === toAccountId) throw new Error('Pick two different accounts')

  const date = args.date ?? Date.now()
  const monthKey = monthKeyOf(date)
  const refId = newId()
  const batch = writeBatch(db)

  for (const [accountId, delta] of [
    [fromAccountId, -amount],
    [toAccountId, amount],
  ] as const) {
    const txnId = newId()
    batch.set(doc(db, COL.accountTxns, txnId), {
      ...newDoc(uid, txnId),
      accountId,
      amount: delta,
      type: 'transfer',
      partyId: '',
      refType: 'transfer',
      refId,
      date,
      monthKey,
      note: args.note ?? '',
    })
    batch.set(
      doc(db, COL.accountBalances, accountId),
      { id: accountId, accountId, balance: increment(delta), updatedAt: Date.now() },
      { merge: true },
    )
  }

  return batch.commit()
}

/** Names and kinds. Readable by anyone who can take a payment. */
export function watchAccounts(cb: (accounts: Account[]) => void) {
  const q = query(
    collection(db, COL.accounts),
    where('deleted', '==', false),
    orderBy('name'),
  )
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => d.data() as Account)),
    () => cb([]),
  )
}

/** Balances only. Admin-only; a manager's listener simply yields nothing. */
export function watchAccountBalances(cb: (balances: AccountBalance[]) => void) {
  return onSnapshot(
    query(collection(db, COL.accountBalances)),
    (snap) => cb(snap.docs.map((d) => d.data() as AccountBalance)),
    () => cb([]),
  )
}

export function balanceMap(balances: AccountBalance[]): Map<string, Paise> {
  return new Map(balances.map((b) => [b.accountId, b.balance]))
}

/** Cash in hand is derived, not stored -- it is simply the cash-kind accounts. */
export function cashInHand(accounts: Account[], balances: AccountBalance[]): Paise {
  const byId = balanceMap(balances)
  return accounts
    .filter((a) => a.kind === 'cash' && a.active)
    .reduce((sum, a) => sum + (byId.get(a.id) ?? 0), 0)
}

export function totalAcrossAccounts(
  accounts: Account[],
  balances: AccountBalance[],
): Paise {
  const byId = balanceMap(balances)
  return accounts.filter((a) => a.active).reduce((sum, a) => sum + (byId.get(a.id) ?? 0), 0)
}

export const ACCOUNT_KINDS: { value: AccountKind; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'upi', label: 'UPI' },
  { value: 'other', label: 'Other' },
]

export interface AccountDrift {
  accountId: string
  was: Paise
  now: Paise
}

/** Third pass of the recount: rebuild account balances from the cash book. */
export async function recountAccounts(): Promise<AccountDrift[]> {
  const [accountsSnap, txnsSnap, balancesSnap] = await Promise.all([
    getDocs(query(collection(db, COL.accounts), where('deleted', '==', false))),
    getDocs(collection(db, COL.accountTxns)),
    getDocs(collection(db, COL.accountBalances)),
  ])
  const current = new Map(
    balancesSnap.docs.map((d) => [d.id, (d.data() as AccountBalance).balance]),
  )

  const derived = new Map<string, Paise>()
  for (const d of txnsSnap.docs) {
    const t = d.data() as AccountTxn
    if (t.deleted) continue
    derived.set(t.accountId, (derived.get(t.accountId) ?? 0) + t.amount)
  }

  const drift: AccountDrift[] = []
  const batch = writeBatch(db)
  for (const d of accountsSnap.docs) {
    const a = d.data() as Account
    const truth = derived.get(a.id) ?? 0
    const was = current.get(a.id) ?? 0
    if (truth !== was) {
      drift.push({ accountId: a.id, was, now: truth })
      batch.set(
        doc(db, COL.accountBalances, a.id),
        { id: a.id, accountId: a.id, balance: truth, updatedAt: Date.now() },
        { merge: true },
      )
    }
  }
  if (drift.length) await batch.commit()
  return drift
}
