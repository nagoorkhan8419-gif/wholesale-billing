/**
 * The party's own screen: what they owe, their ledger, and a five-second cash
 * entry. Collections happen at random -- the manager bumps into a customer and
 * takes cash on the spot -- so "Take payment" has to be immediate.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Empty, Sheet } from '../../components/ui'
import { formatMoney, toPaise } from '../../lib/money'
import { ageEntries, recordPayment, watchPartyLedger } from '../../data/parties'
import { useApp, useBalanceOf, useT } from '../../store'
import type { LedgerEntry, Paise, PaymentMode } from '../../data/schema'

export default function PartyDetailScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const parties = useApp((s) => s.parties)
  const balanceOf = useBalanceOf()
  const party = parties.find((p) => p.id === id)

  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [payOpen, setPayOpen] = useState(false)

  useEffect(() => {
    if (!id) return
    return watchPartyLedger(id, setEntries)
  }, [id])

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const balance = party ? balanceOf(party.id) : 0
  const isSupplier = party?.type === 'supplier'

  const oldestDays = useMemo(() => {
    const aging = ageEntries(entries)
    const debits = entries.filter((e) => (isSupplier ? e.amount < 0 : e.amount > 0))
    if (!debits.length || Object.values(aging).every((v) => v === 0)) return null
    const oldest = Math.min(...debits.map((e) => e.date))
    return Math.floor((Date.now() - oldest) / 86_400_000)
  }, [entries, isSupplier])

  if (!party) return <Empty title={t('misc.notFound')} />

  // A running balance read top-down is what a paper ledger shows.
  let running = balance
  const rows = entries.map((e) => {
    const row = { entry: e, balanceAfter: running }
    running -= e.amount
    return row
  })

  return (
    <div className="pb-6">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="min-w-0 flex-1">
          <div className="cond truncate text-[17px] font-bold text-ink">{party.name}</div>
          <div className="truncate text-[13px] text-ink-2">
            {party.phone}
            {party.billingAddress ? ` · ${party.billingAddress}` : ''}
          </div>
        </div>
        {party.phone && (
          <a href={`tel:${party.phone.replace(/\D/g, '')}`} className="text-[18px] text-accent">
            ☏
          </a>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 p-4">
        <div className="card p-3.5">
          <div className="text-[11px] tracking-wide text-ink-3 uppercase">
            {isSupplier ? t('party.youOwe') : t('party.owesYou')}
          </div>
          <div className="cond tabular text-[24px] font-bold text-ink">
            {money(Math.abs(balance))}
          </div>
          {oldestDays !== null && (
            <div className="text-[12px] text-ink-2">oldest {oldestDays} days</div>
          )}
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] tracking-wide text-ink-3 uppercase">{t('party.entries')}</div>
          <div className="cond tabular text-[24px] font-bold text-ink">{entries.length}</div>
          <div className="text-[12px] text-ink-2">{t('party.inLedger')}</div>
        </div>
      </div>

      <div className="px-4 pb-2 text-[12px] tracking-wide text-ink-3 uppercase">{t('party.ledger')}</div>
      {rows.length === 0 ? (
        <div className="px-4">
          <Empty title={t('party.nothingYet')} hint={t('party.billsShowHere')} />
        </div>
      ) : (
        rows.map(({ entry, balanceAfter }) => {
          const inbound = entry.amount < 0
          return (
            <div key={entry.id} className="flex items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-[14px] text-ink">{describe(entry)}</div>
                <div className="text-[12px] text-ink-2">
                  {new Date(entry.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  {entry.mode ? ` · ${entry.mode}` : ''}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div
                  className="tabular text-[14px] font-medium"
                  style={{ color: inbound ? 'var(--flow-in)' : 'var(--text-1)' }}
                >
                  {inbound ? '−' : ''}
                  {money(Math.abs(entry.amount))}
                </div>
                <div className="tabular text-[12px] text-ink-3">
                  bal {money(Math.abs(balanceAfter))}
                </div>
              </div>
            </div>
          )
        })
      )}

      <div className="flex gap-2 px-4 pt-4">
        <Button className="flex-1" onClick={() => setPayOpen(true)}>
          {isSupplier ? t('party.paySupplier') : t('party.takePayment')}
        </Button>
        <Button
          className="flex-1"
          variant="ghost"
          onClick={() => navigate(isSupplier ? '/purchase' : '/bill')}
        >
          {t('party.newBill')}
        </Button>
      </div>

      <TakePaymentSheet
        open={payOpen}
        onClose={() => setPayOpen(false)}
        partyId={party.id}
        partyName={party.name}
        partyType={party.type}
        owed={Math.abs(balance)}
        direction={isSupplier ? 'out' : 'in'}
      />
    </div>
  )
}

function describe(e: LedgerEntry): string {
  switch (e.type) {
    case 'invoice':
      return `Sale bill ${e.note}`
    case 'bill':
      return `Purchase bill ${e.note}`
    case 'payment_in':
      return e.mode ? `${cap(e.mode)} received` : 'Payment received'
    case 'payment_out':
      return e.mode ? `Paid by ${e.mode}` : 'Payment made'
    default:
      return e.note || 'Adjustment'
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Five seconds: a big amount field, three shortcut chips, an account, done.
 * The keypad is the device's own -- this sheet is used standing in a doorway.
 */
export function TakePaymentSheet({
  open,
  onClose,
  partyId,
  partyName,
  partyType,
  owed,
  direction,
}: {
  open: boolean
  onClose: () => void
  partyId: string
  partyName: string
  partyType: 'customer' | 'supplier' | 'both'
  owed: Paise
  direction: 'in' | 'out'
}) {
  const t = useT()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const accounts = useApp((s) => s.accounts)
  const [amount, setAmount] = useState<Paise>(0)
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [accountId, setAccountId] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const effectiveAccount = accountId || accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || ''

  // Round numbers people actually hand over.
  const shortcuts = [owed, 50_000_00, 10_000_00].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).slice(0, 3)

  function submit() {
    if (!profile || amount <= 0) return
    if (!effectiveAccount) return setError('Add an account first, in More → Accounts.')
    setBusy(true)
    setError('')
    try {
      recordPayment({
        uid: profile.uid,
        partyId,
        partyType,
        amount,
        direction,
        accountId: effectiveAccount,
        mode,
        note,
      })
      setAmount(0)
      setNote('')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={direction === 'in' ? t('party.takePayment') : t('party.paySupplier')}>
      <div className="space-y-3 p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[15px] text-ink">{partyName}</span>
          <span className="text-[13px] text-ink-2">
            {direction === 'in' ? t('party.owesYou') : t('party.youOwe')}{' '}
            <strong className="tabular text-ink">{money(owed)}</strong>
          </span>
        </div>

        <input
          autoFocus
          inputMode="decimal"
          value={amount ? amount / 100 : ''}
          onChange={(e) => setAmount(toPaise(e.target.value))}
          placeholder="0"
          className="cond tabular w-full rounded-lg border border-hairline bg-surface px-4 py-4 text-center text-[32px] font-bold text-ink outline-none focus:border-accent"
        />

        <div className="flex gap-2">
          {shortcuts.map((v, i) => (
            <button
              key={v}
              onClick={() => setAmount(v)}
              className="flex-1 rounded-lg bg-sunken py-2.5 text-[14px] text-ink"
            >
              {i === 0 && v === owed ? t('action.full') : money(v)}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {(['cash', 'upi', 'bank'] as PaymentMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className="flex-1 rounded-lg border px-2 py-2.5 text-[13px] capitalize"
              style={{
                background: mode === m ? 'var(--accent-wash)' : 'var(--bg-surface)',
                borderColor: mode === m ? 'var(--accent)' : 'var(--border)',
                color: 'var(--text-1)',
              }}
            >
              {m}
            </button>
          ))}
        </div>

        {accounts.length > 1 && (
          <select
            value={effectiveAccount}
            onChange={(e) => setAccountId(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-[14px] text-ink"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('party.noteOptional')}
          className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
        />

        {error && <p className="text-[13px] text-bad">{error}</p>}

        <Button className="w-full" onClick={submit} disabled={busy || amount <= 0}>
          {amount > 0 ? `${direction === 'in' ? 'Received' : 'Paid'} ${money(amount)}` : 'Enter an amount'}
        </Button>
      </div>
    </Sheet>
  )
}
