/**
 * Phone and PIN. Nothing clever, per the design.
 *
 * On a brand-new project there is no owner yet and no server to create one, so
 * the same screen doubles as the one-time setup.
 */
import { useEffect, useState } from 'react'
import { Button, Input } from '../../components/ui'
import { brand } from '../../lib/brand'
import LanguageSwitch from '../../components/LanguageSwitch'
import { useApp } from '../../store'
import {
  AuthError,
  checkPassword,
  createFirstOwner,
  isValidPhone,
  needsBootstrap,
  signIn,
} from '../../data/auth'

export default function LoginScreen() {
  const org = useApp((s) => s.org)
  const minLength = org.adminPasswordMinLength || 10

  const [mode, setMode] = useState<'checking' | 'signin' | 'setup'>('checking')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    needsBootstrap()
      .then((fresh) => setMode(fresh ? 'setup' : 'signin'))
      // Offline on first launch: assume an account exists rather than offering
      // to create a second owner on a shop that already has one.
      .catch(() => setMode('signin'))
  }, [])

  async function submit() {
    setError('')
    if (!isValidPhone(phone)) return setError('Enter a 10-digit phone number.')

    if (mode === 'setup') {
      if (!name.trim()) return setError('Enter the owner name.')
      // Setting up means creating the OWNER, so the password rule applies here.
      const check = checkPassword(pin, minLength)
      if (!check.ok) return setError(check.problem as string)
    } else if (pin.length < 4) {
      // Signing in, the role is not known yet, so this only rejects the obviously
      // empty. Firebase decides whether the secret is actually right.
      return setError('Enter your PIN or password.')
    }

    setBusy(true)
    try {
      if (mode === 'setup') await createFirstOwner(phone, pin, name.trim())
      else await signIn(phone, pin)
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex h-full flex-col justify-center bg-app px-6">
      {/* Before sign-in there is no Settings to reach, so it lives here too. */}
      <div className="absolute top-4 right-4">
        <LanguageSwitch />
      </div>

      <div className="mb-8">
        <div
          className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl text-[22px] font-bold"
          style={{ background: 'var(--brand-deep)', color: '#fff' }}
        >
          {(org.name || brand.name).charAt(0)}
        </div>
        <h1 className="cond text-[26px] font-bold text-ink">{org.name || brand.name}</h1>
        <p className="text-[14px] text-ink-2">
          {mode === 'setup' ? 'Set up the owner account' : brand.tagline}
        </p>
      </div>

      <div className="space-y-3">
        {mode === 'setup' && (
          <Input
            label="Owner name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mahesh Kumar"
          />
        )}
        <Input
          label="Phone"
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="98240 11245"
          autoComplete="username"
        />
        <Input
          label={mode === 'setup' ? 'Owner password' : 'PIN or password'}
          type="password"
          // Setup creates an owner, so let them type a real password. Signing in
          // accepts either, because the role is unknown until Firebase answers.
          inputMode={mode === 'setup' ? 'text' : undefined}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder={mode === 'setup' ? 'a long phrase you will remember' : '••••••'}
          autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
          hint={
            mode === 'setup'
              ? `At least ${minLength} characters. Staff you add later sign in with a short PIN instead.`
              : undefined
          }
          error={error || undefined}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />

        <Button className="w-full" onClick={submit} disabled={busy || mode === 'checking'}>
          {busy
            ? 'Please wait…'
            : mode === 'setup'
              ? 'Create owner account'
              : 'Sign in'}
        </Button>

        <p className="pt-1 text-center text-[13px] text-ink-3">
          {mode === 'setup'
            ? 'This is the owner account. It can see every number in the business, so it takes a password rather than a PIN.'
            : 'Works offline once signed in'}
        </p>
      </div>
    </div>
  )
}
