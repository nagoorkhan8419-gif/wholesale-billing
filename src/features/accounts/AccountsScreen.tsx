/**
 * Cash in hand leads, because it is the one number an owner can check against
 * the drawer -- which is why they trust it and open the app for it.
 */
import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { Button, Empty, Input, SectionLabel, Select, Sheet } from '../../components/ui'
import { formatMoney, toPaise } from '../../lib/money'
import { db } from '../../lib/firebase'
import { ACCOUNT_KINDS, cashInHand, createAccount, transfer } from '../../data/accounts'
import { COL, type AccountKind, type AccountTxn, type Paise } from '../../data/schema'
import { useApp, useAccountBalance, useT } from '../../store'

export default function AccountsScreen() {
  const t = useT()
  const org = useApp((s) => s.org)
  const accounts = useApp((s) => s.accounts)
  const accountBalances = useApp((s) => s.accountBalances)
  const balanceOf = useAccountBalance()
  const parties = useApp((s) => s.parties)
  const profile = useApp((s) => s.profile)

  const [txns, setTxns] = useState<AccountTxn[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)

  // Today's movement only: the full cash book lives in each account's history.
  useEffect(() => {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    return onSnapshot(
      query(
        collection(db, COL.accountTxns),
        where('date', '>=', startOfDay.getTime()),
        orderBy('date', 'desc'),
      ),
      (snap) => setTxns(snap.docs.map((d) => d.data() as AccountTxn)),
      () => setTxns([]),
    )
  }, [])

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const cash = cashInHand(accounts, accountBalances)
  const todayNet = txns.reduce((s, t) => s + t.amount, 0)
  const partyName = useMemo(
    () => new Map(parties.map((p) => [p.id, p.name])),
    [parties],
  )

  return (
    <div className="pb-6">
      <div className="bg-surface px-4 py-4">
        <div className="text-[11px] tracking-wide text-ink-3 uppercase">{t('dash.cashInHand')}</div>
        <div className="cond tabular text-[30px] font-bold text-ink">{money(cash)}</div>
        {todayNet !== 0 && (
          <div
            className="tabular text-[13px]"
            style={{ color: todayNet > 0 ? 'var(--flow-in)' : 'var(--flow-out)' }}
          >
            {todayNet > 0 ? '+' : '−'}
            {money(Math.abs(todayNet))} today
          </div>
        )}
      </div>

      <SectionLabel>{t('acct.accounts')}</SectionLabel>
      {accounts.length === 0 ? (
        <div className="px-4">
          <Empty
            title={t('acct.noAccounts')}
            hint={t('acct.noAccountsHint')}
            action={<Button onClick={() => setAddOpen(true)}>{t('acct.addAccount')}</Button>}
          />
        </div>
      ) : (
        accounts.map((a) => (
          <div key={a.id} className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-medium"
                style={{ background: 'var(--bg-sunken)', color: 'var(--text-2)' }}
              >
                {a.kind === 'cash' ? '₹' : a.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium text-ink">{a.name}</div>
                <div className="text-[13px] text-ink-2 capitalize">{a.kind}</div>
              </div>
            </div>
            <span className="tabular text-[15px] font-medium text-ink">{money(balanceOf(a.id))}</span>
          </div>
        ))
      )}

      {accounts.length > 0 && (
        <div className="flex gap-2 px-4 pt-4">
          <Button className="flex-1" variant="ghost" onClick={() => setAddOpen(true)}>
            {t('acct.addAccount')}
          </Button>
          {accounts.length > 1 && (
            <Button className="flex-1" variant="ghost" onClick={() => setTransferOpen(true)}>
              {t('acct.transfer')}
            </Button>
          )}
        </div>
      )}

      <SectionLabel>{t('acct.todaysMovement')}</SectionLabel>
      {txns.length === 0 ? (
        <div className="px-4">
          <Empty title={t('acct.nothingToday')} />
        </div>
      ) : (
        txns.map((t) => (
          <div key={t.id} className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-[14px] text-ink">
                {t.partyId ? partyName.get(t.partyId) ?? 'Party' : describeTxn(t)}
              </div>
              <div className="text-[12px] text-ink-2">
                {accounts.find((a) => a.id === t.accountId)?.name ?? ''}
                {t.note ? ` · ${t.note}` : ''}
              </div>
            </div>
            <span
              className="tabular shrink-0 text-[14px] font-medium"
              style={{ color: t.amount > 0 ? 'var(--flow-in)' : 'var(--flow-out)' }}
            >
              {t.amount > 0 ? '+' : '−'}
              {money(Math.abs(t.amount))}
            </span>
          </div>
        ))
      )}

      <AddAccountSheet open={addOpen} onClose={() => setAddOpen(false)} uid={profile?.uid ?? ''} />
      <TransferSheet open={transferOpen} onClose={() => setTransferOpen(false)} uid={profile?.uid ?? ''} />
    </div>
  )
}

function describeTxn(t: AccountTxn): string {
  switch (t.type) {
    case 'expense':
      return 'Expense'
    case 'transfer':
      return 'Transfer'
    case 'opening':
      return 'Opening balance'
    default:
      return 'Adjustment'
  }
}

function AddAccountSheet({ open, onClose, uid }: { open: boolean; onClose: () => void; uid: string }) {
  const t = useT()
  const accounts = useApp((s) => s.accounts)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<AccountKind>('cash')
  const [opening, setOpening] = useState<Paise>(0)

  return (
    <Sheet open={open} onClose={onClose} title={t('acct.addAccount')}>
      <div className="space-y-3 p-4">
        <Input label={t('party.name')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cash box" />
        <Select label={t('acct.kind')} value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
          {ACCOUNT_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Input
          label={t('acct.openingBalance')}
          inputMode="decimal"
          value={opening ? opening / 100 : ''}
          onChange={(e) => setOpening(toPaise(e.target.value))}
        />
        <Button
          className="w-full"
          disabled={!name.trim() || !uid}
          onClick={() => {
            createAccount(uid, {
              name: name.trim(),
              kind,
              isDefault: accounts.length === 0,
              active: true,
              openingBalance: opening,
            })
            setName('')
            setOpening(0)
            onClose()
          }}
        >
          {t('acct.addAccount')}
        </Button>
      </div>
    </Sheet>
  )
}

function TransferSheet({ open, onClose, uid }: { open: boolean; onClose: () => void; uid: string }) {
  const t = useT()
  const org = useApp((s) => s.org)
  const accounts = useApp((s) => s.accounts)
  const balanceOf = useAccountBalance()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState<Paise>(0)
  const [error, setError] = useState('')

  const fromId = from || accounts[0]?.id || ''
  const toId = to || accounts[1]?.id || ''

  return (
    <Sheet open={open} onClose={onClose} title={t('acct.transferBetween')}>
      <div className="space-y-3 p-4">
        <Select label={t('form.from')} value={fromId} onChange={(e) => setFrom(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {formatMoney(balanceOf(a.id), org.currencySymbol)}
            </option>
          ))}
        </Select>
        <Select label={t('form.to')} value={toId} onChange={(e) => setTo(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Input
          label={t('form.amount')}
          inputMode="decimal"
          value={amount ? amount / 100 : ''}
          onChange={(e) => setAmount(toPaise(e.target.value))}
          error={error || undefined}
        />
        <Button
          className="w-full"
          disabled={amount <= 0 || !uid}
          onClick={() => {
            try {
              transfer({ uid, fromAccountId: fromId, toAccountId: toId, amount })
              setAmount(0)
              setError('')
              onClose()
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          {t('acct.transfer')}
        </Button>
      </div>
    </Sheet>
  )
}
