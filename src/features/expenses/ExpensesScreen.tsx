/**
 * Three kinds, one list. The left edge marks the kind; a note is required,
 * because three months later nobody remembers what a small amount was for.
 */
import { useMemo, useState } from 'react'
import { Button, Empty, Input, Segmented, Select, Sheet } from '../../components/ui'
import { formatMoney, toPaise } from '../../lib/money'
import { monthKeyOf } from '../../data/base'
import { EXPENSE_SCOPES, recordExpense, recurringTemplate } from '../../data/expenses'
import { useApp, useT } from '../../store'
import type { ExpenseScope, Paise } from '../../data/schema'

const SCOPE_COLOR: Record<ExpenseScope, string> = {
  purchase: 'var(--flow-out)',
  monthly: 'var(--brand-deep)',
  misc: 'var(--text-3)',
}

type Filter = 'all' | ExpenseScope

export default function ExpensesScreen() {
  const t = useT()
  const org = useApp((s) => s.org)
  const expenses = useApp((s) => s.expenses)
  const profile = useApp((s) => s.profile)
  const [filter, setFilter] = useState<Filter>('all')
  const [addOpen, setAddOpen] = useState(false)

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const thisMonth = monthKeyOf()
  const monthExpenses = expenses.filter((e) => e.monthKey === thisMonth)
  const monthTotal = monthExpenses.reduce((s, e) => s + e.amount, 0)

  const counts = {
    purchase: monthExpenses.filter((e) => e.scope === 'purchase').length,
    monthly: monthExpenses.filter((e) => e.scope === 'monthly').length,
    misc: monthExpenses.filter((e) => e.scope === 'misc').length,
  }

  const shown = filter === 'all' ? expenses : expenses.filter((e) => e.scope === filter)

  /** Biggest categories this month, so the shape of the month reads at a glance. */
  const topCategories = useMemo(() => {
    const byCategory = new Map<string, Paise>()
    for (const e of monthExpenses) {
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount)
    }
    return [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
  }, [monthExpenses])

  return (
    <div className="pb-6">
      <div className="bg-surface px-4 py-4">
        <div className="text-[11px] tracking-wide text-ink-3 uppercase">
          {t('dash.thisMonth')} · {monthExpenses.length} {t('exp.entries')}
        </div>
        <div className="cond tabular text-[30px] font-bold text-ink">{money(monthTotal)}</div>
        {topCategories.length > 0 && (
          <div className="text-[13px] text-ink-2">
            {topCategories.map(([c, v]) => `${c} ${money(v)}`).join(' · ')}
          </div>
        )}
      </div>

      <div className="bg-app px-4 py-3">
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('stock.all') },
            { value: 'purchase', label: `${t('exp.onABill')} ${counts.purchase}` },
            { value: 'monthly', label: `${t('exp.monthly')} ${counts.monthly}` },
            { value: 'misc', label: `${t('exp.misc')} ${counts.misc}` },
          ]}
        />
      </div>

      {shown.length === 0 ? (
        <div className="px-4">
          <Empty title={t('exp.none')} hint={t('exp.noneHint')} />
        </div>
      ) : (
        shown.map((e) => (
          <div key={e.id} className="relative flex items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3">
            <span className="absolute top-0 bottom-0 left-0 w-1" style={{ background: SCOPE_COLOR[e.scope] }} />
            <div className="min-w-0">
              <div className="text-[15px] font-medium text-ink">
                {e.category}
                <span className="text-[13px] font-normal text-ink-3">
                  {e.scope === 'monthly' ? ' · monthly' : e.purchaseBillId ? ' · on a bill' : ''}
                </span>
              </div>
              {e.note && <div className="text-[13px] text-ink-2">{e.note}</div>}
            </div>
            <div className="shrink-0 text-right">
              <div className="tabular text-[15px] font-medium text-ink">{money(e.amount)}</div>
              <div className="text-[12px] text-ink-3">
                {new Date(e.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </div>
            </div>
          </div>
        ))
      )}

      <div className="px-4 pt-4">
        <Button className="w-full" onClick={() => setAddOpen(true)}>
          {t('exp.addExpense')}
        </Button>
        <p className="mt-2 text-center text-[12px] text-ink-3">
          {t('exp.noteRequired')}
        </p>
      </div>

      <AddExpenseSheet open={addOpen} onClose={() => setAddOpen(false)} uid={profile?.uid ?? ''} />
    </div>
  )
}

function AddExpenseSheet({ open, onClose, uid }: { open: boolean; onClose: () => void; uid: string }) {
  const t = useT()
  const accounts = useApp((s) => s.accounts)
  const expenses = useApp((s) => s.expenses)
  const purchases = useApp((s) => s.purchases)

  const [scope, setScope] = useState<ExpenseScope>('misc')
  const [category, setCategory] = useState('')
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState<Paise>(0)
  const [accountId, setAccountId] = useState('')
  const [billId, setBillId] = useState('')
  const [error, setError] = useState('')

  const effectiveAccount = accountId || accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || ''

  // Last month's recurring expenses, offered as a prefill. There is no server to
  // auto-post on the 1st, so this is a one-tap repeat rather than a fake scheduler.
  const previousMonth = useMemo(() => {
    const d = new Date()
    d.setMonth(d.getMonth() - 1)
    return monthKeyOf(d)
  }, [])
  const templates = useMemo(
    () => recurringTemplate(expenses, previousMonth),
    [expenses, previousMonth],
  )

  return (
    <Sheet open={open} onClose={onClose} title={t('exp.addExpense')}>
      <div className="space-y-3 p-4">
        <Segmented<ExpenseScope>
          value={scope}
          onChange={setScope}
          options={EXPENSE_SCOPES.map((s) => ({ value: s.value, label: s.label, hint: s.hint }))}
        />

        {scope === 'monthly' && templates.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tpl) => (
              <button
                key={tpl.category}
                onClick={() => {
                  setCategory(tpl.category)
                  setAmount(tpl.amount)
                  setNote(tpl.note)
                }}
                className="rounded-lg bg-sunken px-2.5 py-1.5 text-[13px] text-ink-2"
              >
                {t('exp.repeat')} {tpl.category}
              </button>
            ))}
          </div>
        )}

        <Input label={t('form.whatFor')} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Tempo freight" />
        <Input
          label={t('form.amount')}
          inputMode="decimal"
          value={amount ? amount / 100 : ''}
          onChange={(e) => setAmount(toPaise(e.target.value))}
        />

        {scope === 'purchase' && purchases.length > 0 && (
          <Select label={t('exp.onWhichBill')} value={billId} onChange={(e) => setBillId(e.target.value)}>
            <option value="">{t('exp.notLinked')}</option>
            {purchases.slice(0, 30).map((b) => (
              <option key={b.id} value={b.id}>
                {b.billNo} · {b.partyName}
              </option>
            ))}
          </Select>
        )}

        {accounts.length > 0 && (
          <Select label={t('form.paidFrom')} value={effectiveAccount} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        )}

        <Input
          label={t('form.note')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Driver paid cash at godown"
          hint={t('form.required')}
          error={error || undefined}
        />

        <Button
          className="w-full"
          disabled={!category.trim() || amount <= 0 || !note.trim() || !uid}
          onClick={() => {
            try {
              recordExpense(uid, {
                scope,
                category: category.trim(),
                note: note.trim(),
                amount,
                accountId: effectiveAccount,
                purchaseBillId: billId,
                date: Date.now(),
              })
              setCategory('')
              setNote('')
              setAmount(0)
              setError('')
              onClose()
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          {t('exp.saveExpense')}
        </Button>
      </div>
    </Sheet>
  )
}
