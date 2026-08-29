/**
 * Phone + PIN sign-in, as the design specifies.
 *
 * This is NOT Firebase phone auth: that sends an SMS per login, which needs a
 * billing account and would break the zero-cost requirement. Instead the phone
 * number is mapped to a stable synthetic email address and the PIN is the
 * password, so we get Firebase Auth's session handling, offline token refresh
 * and rules integration for free, with no SMS in the loop.
 *
 * The trade-off, stated plainly: a PIN is a weak password. It is appropriate
 * here because accounts are created by the owner for a 3-4 person shop, not
 * self-registered, and there is no public sign-up. PIN length is a setting --
 * 4 is faster at the counter, 6 is meaningfully harder to shoulder-surf.
 */
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updatePassword,
  type Auth,
} from 'firebase/auth'
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { doc, getDocFromServer, serverTimestamp, writeBatch } from 'firebase/firestore'
import { auth, db, usingEmulator } from '../lib/firebase'
import { firebaseConfig } from '../lib/brand'
import { COL, SCHEMA_VERSION, type Role, type User } from './schema'
import { createUserProfile } from './users'

/** The owner document, built here so it can go in the same batch as the claim. */
function ownerProfile(uid: string, phone: string, displayName: string): User {
  const now = Date.now()
  return {
    id: uid,
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    createdBy: uid,
    updatedAt: now,
    serverAt: null,
    deleted: false,
    uid,
    email: phone,
    displayName,
    role: 'admin',
    active: true,
    invoiceSeriesPrefix: 'A',
    nextInvoiceNo: 1,
    nextBillNo: 1,
  }
}

/** Digits only. "+91 98240 11245" and "9824011245" are the same account. */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  // Indian numbers are 10 digits; strip a 91 country prefix if one was typed.
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

export function isValidPhone(phone: string): boolean {
  return /^\d{10}$/.test(normalizePhone(phone))
}

/**
 * The synthetic address. It never receives mail; it exists so Firebase Auth has
 * a unique identifier. Scoped to the project so two brands cannot collide.
 */
function phoneToEmail(phone: string): string {
  return `${normalizePhone(phone)}@${firebaseConfig.projectId || 'local'}.stockbook`
}

/**
 * Firebase requires at least six characters, so a 4-digit PIN is extended with
 * a fixed, non-secret suffix. This adds no security -- it is purely to satisfy
 * the minimum -- which is exactly why 6 is the default, and why an owner should
 * use a real password instead.
 *
 * Anything six characters or longer, PIN or password, passes through untouched.
 */
function pinToPassword(secret: string): string {
  return secret.length >= 6 ? secret : `${secret}::pin`
}

export function isValidPin(pin: string, length: number): boolean {
  return new RegExp(`^\\d{${length}}$`).test(pin)
}

export interface PasswordCheck {
  ok: boolean
  problem?: string
}

/**
 * Length is what actually resists guessing, so it is the requirement. No
 * symbol-and-capital rules: they push people towards Passw0rd! and away from
 * the long memorable phrases that are genuinely stronger.
 */
export function checkPassword(password: string, minLength: number): PasswordCheck {
  if (password.length < minLength) {
    return { ok: false, problem: `Use at least ${minLength} characters.` }
  }
  if (/^\d+$/.test(password)) {
    return { ok: false, problem: 'Digits alone are easy to guess. Add some words.' }
  }
  const weak = ['password', '12345678', 'qwerty', 'admin', 'stockbook']
  if (weak.some((w) => password.toLowerCase().includes(w))) {
    return { ok: false, problem: 'That contains a very common word. Pick something else.' }
  }
  return { ok: true }
}

export class AuthError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

/** Firebase's codes are for developers; these are for someone behind a counter. */
function friendly(code: string, action: 'signin' | 'create' = 'signin'): string {
  switch (code) {
    case 'auth/weak-password':
      return 'That PIN is too easy to guess. Use a different one.'
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is switched off in this Firebase project. Turn it on under Authentication.'
    case 'auth/invalid-email':
      return 'That phone number is not valid.'
  }
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong phone number or PIN.'
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a minute and try again.'
    case 'auth/network-request-failed':
      return 'No connection. Sign in once with internet, then it works offline.'
    case 'auth/email-already-in-use':
      return 'That phone number already has an account.'
    default:
      return action === 'create'
        ? 'Could not create the account. Try again.'
        : 'Could not sign in. Try again.'
  }
}

export async function signIn(phone: string, pin: string): Promise<void> {
  try {
    await signInWithEmailAndPassword(auth, phoneToEmail(phone), pinToPassword(pin))
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'unknown'
    throw new AuthError(friendly(code), code)
  }
}

export function signOut(): Promise<void> {
  return fbSignOut(auth)
}

/**
 * True when this shop has never been set up.
 *
 * Reads the bootstrap sentinel, which is world-readable precisely so a
 * signed-out visitor can ask this question. Deliberately from the SERVER: a
 * normal read is served from an empty local cache when offline and would say
 * "not set up", offering to create a second owner on a shop that already has
 * one. Offline this throws, and the caller falls back to the sign-in form.
 */
export async function needsBootstrap(): Promise<boolean> {
  const snap = await getDocFromServer(doc(db, COL.config, 'bootstrap'))
  return !snap.exists()
}

/**
 * Creates the first owner and claims the shop, in one batch.
 *
 * The sentinel and the owner profile are written together so the window in
 * which a second person could also self-assign ownership does not exist. Once
 * config/bootstrap is there, the rules refuse any further self-made admin.
 */
export async function createFirstOwner(
  phone: string,
  pin: string,
  displayName: string,
): Promise<void> {
  const email = phoneToEmail(phone)
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, pinToPassword(pin))
    const uid = cred.user.uid

    const batch = writeBatch(db)
    batch.set(doc(db, COL.config, 'bootstrap'), {
      claimedBy: uid,
      claimedAt: serverTimestamp(),
    })
    batch.set(doc(db, COL.users, uid), ownerProfile(uid, phone, displayName))
    await batch.commit()
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'unknown'
    throw new AuthError(friendly(code, 'create'), code)
  }
}

/**
 * Adds a staff account without disturbing the admin's own session.
 *
 * createUserWithEmailAndPassword signs the new user in on whichever Auth
 * instance it is given, so this uses a throwaway secondary app -- the standard
 * client-side workaround for having no server to do it.
 */
export async function createStaffUser(args: {
  phone: string
  pin: string
  displayName: string
  role: Role
  seriesPrefix: string
}): Promise<string> {
  const secondary = initializeApp(firebaseConfig, `staff-${Date.now()}`)
  const secondaryAuth: Auth = getAuth(secondary)
  // The secondary app is a fresh Firebase instance and knows nothing about the
  // emulator, so it would try to reach the real backend in local development.
  if (usingEmulator) {
    connectAuthEmulator(secondaryAuth, 'http://127.0.0.1:9099', { disableWarnings: true })
  }
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      phoneToEmail(args.phone),
      pinToPassword(args.pin),
    )
    await createUserProfile(
      cred.user.uid,
      args.phone,
      args.displayName,
      args.role,
      args.seriesPrefix,
    )
    await fbSignOut(secondaryAuth)
    return cred.user.uid
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'unknown'
    throw new AuthError(friendly(code, 'create'), code)
  } finally {
    await deleteApp(secondary)
  }
}

/**
 * Changes the signed-in user's own PIN or password.
 *
 * Re-authenticates first with the current secret. Firebase requires a recent
 * login before a password change, and asking for the current one is the right
 * check anyway: without it, an unattended unlocked phone is enough to lock the
 * real owner out of their own shop.
 *
 * Note there is deliberately no admin-resets-someone-else's-PIN function.
 * Firebase only allows that from the Admin SDK, which needs a server, and the
 * free plan has none. See resetGuidance() for the honest workaround.
 */
export async function changeOwnSecret(
  currentSecret: string,
  newSecret: string,
): Promise<void> {
  const user = auth.currentUser
  if (!user?.email) throw new AuthError('Not signed in', 'auth/no-user')

  try {
    await reauthenticateWithCredential(
      user,
      EmailAuthProvider.credential(user.email, pinToPassword(currentSecret)),
    )
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'unknown'
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
      throw new AuthError('That is not your current PIN or password.', code)
    }
    throw new AuthError(friendly(code), code)
  }

  try {
    await updatePassword(user, pinToPassword(newSecret))
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'unknown'
    throw new AuthError(friendly(code, 'create'), code)
  }
}

/**
 * What an owner can actually do when someone forgets their PIN.
 *
 * Nothing in this app can reset it. Firebase exposes that only through the
 * Admin SDK (server-side), and password-reset emails cannot help either,
 * because sign-in identities here are synthetic addresses that receive no mail.
 * Saying so plainly beats a button that looks like it should work.
 */
export function resetGuidance(): string {
  return (
    'PINs cannot be reset from inside the app — only the person who knows the ' +
    'current one can change it, under Me. If it is genuinely forgotten, switch ' +
    'that account off and create a new one with a different phone number. ' +
    'Their past bills stay in the shop records under the old account.'
  )
}

/** Suggests the next free series prefix: A, B, C... */
export function nextSeriesPrefix(used: string[]): string {
  const taken = new Set(used.map((p) => p.toUpperCase()))
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i)
    if (!taken.has(letter)) return letter
  }
  return 'Z'
}
