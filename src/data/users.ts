/**
 * Users and roles.
 *
 * There are no Cloud Functions on the Firebase free plan, so the role cannot
 * live in a custom auth claim. It lives in users/{uid}.role and the security
 * rules read that document directly. The UI hides what a manager may not do;
 * the rules are what actually enforce it.
 */
import { collection, doc, onSnapshot, query, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { newDoc, touch } from './base'
import { COL } from './schema'
import type { Role, User } from './schema'

/** Everyone on the shop. Admin-only in practice; managers get an empty list. */
export function watchUsers(cb: (users: User[]) => void) {
  return onSnapshot(
    query(collection(db, COL.users)),
    (snap) => cb(snap.docs.map((d) => d.data() as User)),
    () => cb([]),
  )
}

export function watchUser(uid: string, cb: (user: User | null) => void) {
  return onSnapshot(doc(db, COL.users, uid), (snap) =>
    cb(snap.exists() ? (snap.data() as User) : null),
  )
}

/**
 * Creates the profile document for an authenticated user.
 * The very first user to sign in becomes the admin -- with no server to run
 * bootstrap logic, the rules allow exactly one self-assigned admin, after which
 * only an existing admin can mint roles.
 */
export function createUserProfile(
  uid: string,
  phone: string,
  displayName: string,
  role: Role,
  invoiceSeriesPrefix: string,
) {
  const profile: User = {
    ...newDoc(uid, uid),
    uid,
    email: phone,
    displayName,
    role,
    active: true,
    invoiceSeriesPrefix,
    nextInvoiceNo: 1,
    nextBillNo: 1,
  }
  return setDoc(doc(db, COL.users, uid), profile)
}

/**
 * Name and phone as DISPLAYED. Changing the phone here does not change how they
 * sign in -- the sign-in identity is fixed when the account is created, because
 * Firebase Auth owns it and there is no server to migrate it.
 */
export function updateUserDetails(
  actorUid: string,
  targetUid: string,
  patch: { displayName?: string; email?: string; invoiceSeriesPrefix?: string },
) {
  return updateDoc(doc(db, COL.users, targetUid), { ...patch, ...touch(actorUid) })
}

export function setUserRole(actorUid: string, targetUid: string, role: Role) {
  return updateDoc(doc(db, COL.users, targetUid), { role, ...touch(actorUid) })
}

export function setUserActive(actorUid: string, targetUid: string, active: boolean) {
  return updateDoc(doc(db, COL.users, targetUid), { active, ...touch(actorUid) })
}

/** Capability checks used by the UI. Mirrors firestore.rules -- keep in sync. */
export const can = {
  viewDashboard: (u: User | null) => u?.role === 'admin',
  viewOrgTotals: (u: User | null) => u?.role === 'admin',
  viewAccounts: (u: User | null) => u?.role === 'admin',
  viewExpenses: (u: User | null) => u?.role === 'admin',
  viewSupplierDues: (u: User | null) => u?.role === 'admin',
  viewCostAndMargin: (u: User | null) => u?.role === 'admin',
  voidDocuments: (u: User | null) => u?.role === 'admin',
  adjustStock: (u: User | null) => u?.role === 'admin',
  manageUsers: (u: User | null) => u?.role === 'admin',
  manageSettings: (u: User | null) => u?.role === 'admin',
  exportData: (u: User | null) => u?.role === 'admin',
  bill: (u: User | null) => !!u?.active,
  manageMasters: (u: User | null) => !!u?.active,
}
