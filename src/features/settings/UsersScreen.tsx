/**
 * Who can use this app.
 *
 * There is no server to invite people from, so the owner creates accounts
 * directly. Each new user gets their own invoice series prefix, which is what
 * makes offline bill numbering collision-free without any coordination.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Input, SectionLabel, Segmented, Sheet } from '../../components/ui'
import {
  AuthError,
  checkPassword,
  createStaffUser,
  isValidPhone,
  nextSeriesPrefix,
  resetGuidance,
} from '../../data/auth'
import { setUserActive, setUserRole, updateUserDetails } from '../../data/users'
import { useApp, useT } from '../../store'
import type { Role, User } from '../../data/schema'

export default function UsersScreen() {
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const users = useApp((s) => s.users)
  const me = useApp((s) => s.profile)
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)

  const sorted = [...users].sort((a, b) =>
    a.role === b.role ? a.displayName.localeCompare(b.displayName) : a.role === 'admin' ? -1 : 1,
  )

  return (
    <div className="pb-8">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">{t('user.title')}</div>
        <button onClick={() => setAddOpen(true)} className="text-[15px] text-accent">
          + Add
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="p-4">
          <Empty title={t('user.justYou')} hint={t('user.justYouHint')} />
        </div>
      ) : (
        sorted.map((u) => (
          <div key={u.id} className="border-b border-hairline bg-surface px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-medium"
                  style={{
                    background: u.role === 'admin' ? 'var(--brand-deep)' : 'var(--bg-sunken)',
                    color: u.role === 'admin' ? '#fff' : 'var(--text-2)',
                  }}
                >
                  {u.displayName.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium text-ink">
                    {u.displayName}
                    {u.id === me?.id && <span className="text-[13px] text-ink-3"> · {t('user.you')}</span>}
                  </div>
                  <div className="text-[13px] text-ink-2">
                    {u.email} · {t('user.series')} {u.invoiceSeriesPrefix}
                  </div>
                </div>
              </div>
              <span
                className="shrink-0 rounded-md px-2 py-1 text-[11px] font-medium tracking-wide uppercase"
                style={{
                  background: u.role === 'admin' ? 'var(--accent-wash)' : 'var(--bg-sunken)',
                  color: u.role === 'admin' ? 'var(--accent)' : 'var(--text-2)',
                }}
              >
                {u.role === 'admin' ? 'Owner' : 'Manager'}
              </span>
            </div>

            {/* You cannot demote or switch off your own account and lock yourself out. */}
            {u.id !== me?.id && me && (
              <div className="mt-2.5 flex gap-2">
                <Segmented<Role>
                  className="flex-1"
                  value={u.role}
                  onChange={(role) => setUserRole(me.uid, u.uid, role)}
                  options={[
                    { value: 'manager', label: t('dash.manager') },
                    { value: 'admin', label: t('dash.owner') },
                  ]}
                />
                <button
                  onClick={() => setEditing(u)}
                  className="rounded-lg bg-sunken px-3 text-[13px] text-ink-2"
                >
                  {t('user.edit')}
                </button>
                <button
                  onClick={() => setUserActive(me.uid, u.uid, !u.active)}
                  className="rounded-lg px-3 text-[13px]"
                  style={{
                    background: u.active ? 'var(--bg-sunken)' : 'var(--bad-wash)',
                    color: u.active ? 'var(--text-2)' : 'var(--bad)',
                  }}
                >
                  {u.active ? t('user.switchOff') : t('user.switchedOff')}
                </button>
              </div>
            )}
          </div>
        ))
      )}

      <SectionLabel>{t('user.whatEachRole')}</SectionLabel>
      <div className="px-4 text-[13px] text-ink-2">
        <p className="mb-2">
          <strong className="text-ink">Owner</strong> — everything: dashboard, profit,
          margins, stock value, accounts, expenses, settings and every bill.
        </p>
        <p>
          <strong className="text-ink">Manager</strong> — sale bills, purchase bills, stock
          and products, what each customer owes, and collecting payments. No shop-wide
          totals, no profit, no accounts, no settings.
        </p>
      </div>

      <EditUserSheet
        user={editing}
        onClose={() => setEditing(null)}
        actorUid={me?.uid ?? ''}
      />

      <AddUserSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        pinLength={org.pinLength}
        passwordMinLength={org.adminPasswordMinLength || 10}
        usedPrefixes={users.map((u) => u.invoiceSeriesPrefix)}
      />
    </div>
  )
}

/**
 * Name and phone as SHOWN. The sign-in identity is fixed when Firebase Auth
 * creates the account and there is no server to migrate it, so this screen says
 * that plainly rather than letting someone change a phone number and then find
 * the old one still signs in.
 */
function EditUserSheet({
  user,
  onClose,
  actorUid,
}: {
  user: User | null
  onClose: () => void
  actorUid: string
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)

  // Reset the fields whenever a different user is opened.
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  if (user && loadedFor !== user.id) {
    setLoadedFor(user.id)
    setName(user.displayName)
    setPhone(user.email)
  }

  if (!user) return null

  return (
    <Sheet open={!!user} onClose={onClose} title={t('user.editUser')}>
      <div className="space-y-3 p-4">
        <Input
          label={t('user.displayName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label={t('user.phoneShown')}
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          hint={t('user.phoneNote')}
        />
        <Button
          className="w-full"
          disabled={busy || !name.trim()}
          onClick={async () => {
            setBusy(true)
            try {
              await updateUserDetails(actorUid, user.uid, {
                displayName: name.trim(),
                email: phone.trim(),
              })
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? '…' : t('user.saveChanges')}
        </Button>
        <p className="text-[12px] text-ink-3">{resetGuidance()}</p>
      </div>
    </Sheet>
  )
}

function AddUserSheet({
  open,
  onClose,
  pinLength,
  passwordMinLength,
  usedPrefixes,
}: {
  open: boolean
  onClose: () => void
  pinLength: number
  passwordMinLength: number
  usedPrefixes: string[]
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [role, setRole] = useState<Role>('manager')
  // Switching role changes what the secret must look like, so clear it.
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const prefix = nextSeriesPrefix(usedPrefixes)

  async function submit() {
    setError('')
    if (!name.trim()) return setError('Enter a name.')
    if (!isValidPhone(phone)) return setError('Enter a 10-digit phone number.')

    if (role === 'admin') {
      const check = checkPassword(pin, passwordMinLength)
      if (!check.ok) return setError(check.problem as string)
    } else if (pin.length !== pinLength) {
      return setError(`PIN must be ${pinLength} digits.`)
    }

    setBusy(true)
    try {
      await createStaffUser({
        phone,
        pin,
        displayName: name.trim(),
        role,
        seriesPrefix: prefix,
      })
      setName('')
      setPhone('')
      setPin('')
      onClose()
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Could not create the user.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('user.addUser')}>
      <div className="space-y-3 p-4">
        <Segmented<Role>
          value={role}
          onChange={(r) => {
            setRole(r)
            setPin('')
            setError('')
          }}
          options={[
            { value: 'manager', label: t('dash.manager') },
            { value: 'admin', label: t('dash.owner') },
          ]}
        />
        <Input label={t('party.name')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Suresh Patel" />
        <Input
          label={t('form.phone')}
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="97260 88410"
          hint={t('user.howTheySignIn')}
        />
        {/* An owner can read every number and mint users, so it takes a password. */}
        <Input
          label={role === 'admin' ? t('user.password') : `${t('login.pin')} (${pinLength})`}
          type="password"
          inputMode={role === 'admin' ? 'text' : 'numeric'}
          maxLength={role === 'admin' ? undefined : pinLength}
          value={pin}
          onChange={(e) =>
            setPin(role === 'admin' ? e.target.value : e.target.value.replace(/\D/g, ''))
          }
          autoComplete="new-password"
          hint={
            role === 'admin'
              ? `At least ${passwordMinLength} characters. Bills numbered ${prefix}-0001 onwards.`
              : `Their bills will be numbered ${prefix}-0001 onwards`
          }
          error={error || undefined}
        />
        <Button className="w-full" onClick={submit} disabled={busy}>
          {busy ? '…' : t('user.createUser')}
        </Button>
        <p className="text-[12px] text-ink-3">
          Tell them the {role === 'admin' ? 'password' : 'PIN'} in person — nothing is sent
          by SMS, so there is no cost and nothing to intercept. It is hashed by Firebase and
          never stored in your data.
        </p>
      </div>
    </Sheet>
  )
}
