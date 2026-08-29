/**
 * Changing your own PIN or password.
 *
 * Self-service on purpose: an owner cannot reset someone else's, because
 * Firebase only allows that from the Admin SDK and the free plan has no server
 * to run it. Rather than a button that looks like it should work, the app says
 * so and offers the real workaround.
 */
import { useState } from 'react'
import { AuthError, changeOwnSecret, checkPassword, resetGuidance } from '../../data/auth'
import { Button, Input, Sheet } from '../../components/ui'
import { useApp, useT } from '../../store'

export default function ChangeSecret({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const isAdmin = profile?.role === 'admin'

  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const pinLength = org.pinLength || 6
  const minLength = org.adminPasswordMinLength || 10

  async function submit() {
    setError('')
    if (!current) return setError(t('user.currentSecret'))

    // An owner's account can read every number in the business, so it keeps the
    // password rule even when changing it later.
    if (isAdmin && org.adminUsesPassword) {
      const check = checkPassword(next, minLength)
      if (!check.ok) return setError(check.problem as string)
    } else if (!new RegExp(`^\\d{${pinLength}}$`).test(next)) {
      return setError(`PIN must be ${pinLength} digits.`)
    }
    if (next !== again) return setError('The two do not match.')
    if (next === current) return setError('That is the same as the current one.')

    setBusy(true)
    try {
      await changeOwnSecret(current, next)
      setDone(true)
      setCurrent('')
      setNext('')
      setAgain('')
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Could not change it.')
    } finally {
      setBusy(false)
    }
  }

  const secretLabel = isAdmin && org.adminUsesPassword ? t('user.password') : t('login.pin')

  return (
    <Sheet
      open={open}
      onClose={() => {
        setDone(false)
        onClose()
      }}
      title={t('user.changeMine')}
    >
      <div className="space-y-3 p-4">
        {done ? (
          <>
            <div
              className="rounded-lg p-4 text-[14px]"
              style={{ background: 'var(--flow-in-wash)', color: 'var(--flow-in)' }}
            >
              ✓ {t('user.changed')}
            </div>
            <Button
              className="w-full"
              onClick={() => {
                setDone(false)
                onClose()
              }}
            >
              {t('action.done')}
            </Button>
          </>
        ) : (
          <>
            <Input
              label={t('user.currentSecret')}
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="current-password"
            />
            <Input
              label={`${t('user.newSecret')} — ${secretLabel}`}
              type="password"
              inputMode={isAdmin && org.adminUsesPassword ? 'text' : 'numeric'}
              value={next}
              onChange={(e) =>
                setNext(
                  isAdmin && org.adminUsesPassword
                    ? e.target.value
                    : e.target.value.replace(/\D/g, ''),
                )
              }
              autoComplete="new-password"
              hint={
                isAdmin && org.adminUsesPassword
                  ? `At least ${minLength} characters.`
                  : `${pinLength} digits.`
              }
            />
            <Input
              label={t('user.confirmSecret')}
              type="password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              autoComplete="new-password"
              error={error || undefined}
            />
            <Button className="w-full" onClick={submit} disabled={busy}>
              {busy ? '…' : t('user.saveChanges')}
            </Button>
            <p className="text-[12px] text-ink-3">{resetGuidance()}</p>
          </>
        )}
      </div>
    </Sheet>
  )
}
