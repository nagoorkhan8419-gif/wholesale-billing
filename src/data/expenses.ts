/**
 * Expenses, in three scopes: attached to a purchase bill, recurring monthly, or
 * miscellaneous. Every one carries a note, which the user asked for explicitly.
 *
 * Purchase-level expenses are treated as PERIOD costs, not loaded into item
 * cost. Allocating freight across a colour x size matrix (by quantity? by
 * value? re-spread on a partial receipt?) would contaminate the clean
 * cost-snapshot model for marginal accuracy. The dashboard therefore shows
 * gross profit (sales - COGS) AND net profit (after all expenses), so the
 * expense is visible rather than buried.
 */
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { newId } from '../lib/ids'
import { monthKeyOf, newDoc } from './base'
import { COL } from './schema'
import type { BaseDoc, Expense, ExpenseScope, Paise } from './schema'

export type ExpenseInput = Omit<Expense, keyof BaseDoc | 'monthKey'>

export function recordExpense(uid: string, input: ExpenseInput) {
  if (input.amount <= 0) throw new Error('Expense amount must be positive')
  if (!input.accountId) throw new Error('An expense needs an account to come out of')

  const id = newId()
  const monthKey = monthKeyOf(input.date)
  const batch = writeBatch(db)

  batch.set(doc(db, COL.expenses, id), { ...newDoc(uid, id), ...input, monthKey })

  const txnId = newId()
  batch.set(doc(db, COL.accountTxns, txnId), {
    ...newDoc(uid, txnId),
    accountId: input.accountId,
    amount: -input.amount,
    type: 'expense',
    partyId: '',
    refType: 'expense',
    refId: id,
    date: input.date,
    monthKey,
    note: input.note,
  })
  batch.set(
      doc(db, COL.accountBalances, input.accountId),
      { id: input.accountId, accountId: input.accountId, balance: increment(-input.amount), updatedAt: Date.now() },
      { merge: true },
    )

  const monthId = `month-${monthKey}`
  batch.set(
    doc(db, COL.rollups, monthId),
    { id: monthId, monthKey, expensesTotal: increment(input.amount) },
    { merge: true },
  )

  return { id, synced: batch.commit() }
}

export function watchExpenses(cb: (expenses: Expense[]) => void, monthKey?: string) {
  const base = collection(db, COL.expenses)
  const q = monthKey
    ? query(
        base,
        where('deleted', '==', false),
        where('monthKey', '==', monthKey),
        orderBy('date', 'desc'),
      )
    : query(base, where('deleted', '==', false), orderBy('date', 'desc'))
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => d.data() as Expense)))
}

export const EXPENSE_SCOPES: { value: ExpenseScope; label: string; hint: string }[] = [
  { value: 'purchase', label: 'On a purchase', hint: 'Freight, loading, commission' },
  { value: 'monthly', label: 'Monthly', hint: 'Rent, salary, electricity' },
  { value: 'misc', label: 'Miscellaneous', hint: 'One-off costs' },
]

export function totalExpenses(expenses: Expense[]): Paise {
  return expenses.reduce((sum, e) => sum + e.amount, 0)
}

/**
 * Last month's recurring expenses, as a prefill for this month.
 *
 * There is no server to auto-post on the 1st (Cloud Functions are not on the
 * free plan), so recurring expenses are a one-tap repeat plus a dashboard
 * reminder -- honest, rather than pretending a scheduler exists.
 */
export function recurringTemplate(expenses: Expense[], previousMonthKey: string) {
  return expenses
    .filter((e) => e.scope === 'monthly' && e.monthKey === previousMonthKey)
    .map((e) => ({ category: e.category, amount: e.amount, note: e.note }))
}
