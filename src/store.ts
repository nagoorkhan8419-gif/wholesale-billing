/**
 * One store holding the collections this app is small enough to keep entirely in
 * memory. At 3-4 users and a few thousand documents that is cheaper and simpler
 * than per-screen queries -- and because Firestore serves snapshots from its
 * local cache, the whole app works offline for free.
 *
 * Subscriptions are role-conditional: a manager never even QUERIES the sealed
 * collections, so a rules rejection cannot surface as a console error on a
 * screen they were never meant to see.
 */
import { onAuthStateChanged, type User as AuthUser } from 'firebase/auth'
import { create } from 'zustand'
import { auth } from './lib/firebase'
import { watchSync, type SyncState } from './lib/sync'
import { applyTheme, loadPrefs, savePrefs, type Prefs } from './lib/prefs'
import { dateLocale, makeT, type Lang } from './lib/i18n'
import { defaultOrgConfig, watchOrgConfig } from './data/config'
import { watchItems } from './data/items'
import { watchParties, watchPartyBalances } from './data/parties'
import { watchInvoices } from './data/invoices'
import { watchPurchaseBills } from './data/purchases'
import { balanceMap, watchAccountBalances, watchAccounts } from './data/accounts'
import { costResolver, watchItemCosts } from './data/costs'
import { watchExpenses } from './data/expenses'
import { watchUser, watchUsers } from './data/users'
import type {
  Account,
  AccountBalance,
  Expense,
  Item,
  ItemCost,
  LineEntryMode,
  OrgConfig,
  Party,
  PartyBalance,
  PurchaseBill,
  SaleInvoice,
  User,
} from './data/schema'

interface AppState {
  /** Undefined until Firebase has reported the restored session. */
  authUser: AuthUser | null | undefined
  profile: User | null
  org: OrgConfig
  items: Item[]
  parties: Party[]
  balances: PartyBalance[]
  invoices: SaleInvoice[]
  purchases: PurchaseBill[]
  accounts: Account[]
  accountBalances: AccountBalance[]
  expenses: Expense[]
  costs: ItemCost[]
  costsReadable: boolean
  users: User[]
  sync: SyncState
  pendingSince: number | null
  dataReady: boolean
  prefs: Prefs
}

export const useApp = create<AppState>(() => ({
  authUser: undefined,
  profile: null,
  org: defaultOrgConfig(),
  items: [],
  parties: [],
  balances: [],
  invoices: [],
  purchases: [],
  accounts: [],
  accountBalances: [],
  expenses: [],
  costs: [],
  costsReadable: false,
  users: [],
  sync: 'synced',
  pendingSince: null,
  dataReady: false,
  prefs: loadPrefs(),
}))

let stopData: (() => void)[] = []

function startCommon(uid: string) {
  stopData.push(
    watchUser(uid, (profile) => {
      useApp.setState({ profile })
      // A manager's subscriptions can only start once the role is known.
      if (profile) startRoleScoped(profile)
    }),
    watchOrgConfig((org) => useApp.setState({ org })),
    watchItems((items) => useApp.setState({ items, dataReady: true })),
    watchParties((parties) => useApp.setState({ parties })),
    // Invoice/purchase scopes are attached once the role is known, below.
    // Subscribed for everyone: if the rules seal costs for this role, the
    // listener simply yields nothing and costsReadable stays false, which makes
    // the sale batch mark its margin snapshot pending instead of recording zero
    // as if it were real.
    watchItemCosts((costs) =>
      useApp.setState({ costs, costsReadable: costs.length > 0 }),
    ),
    watchSync((sync) => {
      // Remember when writes started queueing, so the UI can escalate a stale queue.
      const prev = useApp.getState()
      useApp.setState({
        sync,
        pendingSince:
          sync === 'synced' ? null : (prev.pendingSince ?? Date.now()),
      })
    }),
  )
}

let roleScopedStarted = false

function startRoleScoped(profile: User) {
  if (roleScopedStarted) return
  roleScopedStarted = true

  const isAdmin = profile.role === 'admin'
  // Only two manager scopes are actually enforceable: own bills, or all bills.
  // A rolling date window cannot be proven for a list query, so it is not
  // offered -- see the note in firestore.rules.
  const seesAll = useApp.getState().org.managerHistoryDays === -1

  // Each of these queries carries the SAME constraint its security rule checks.
  // Firestore rejects a query it cannot prove is allowed, so querying broadly
  // and filtering in the client would not be a leak -- it would be an empty app.
  stopData.push(
    watchPartyBalances(
      (balances) => useApp.setState({ balances }),
      isAdmin ? undefined : 'customer',
    ),
    watchInvoices(
      (invoices) => useApp.setState({ invoices }),
      isAdmin || seesAll
        ? { mode: 'all', uid: profile.uid, windowDays: 0 }
        : { mode: 'own', uid: profile.uid, windowDays: 0 },
    ),
    watchPurchaseBills(
      (purchases) => useApp.setState({ purchases }),
      isAdmin || seesAll ? undefined : profile.uid,
    ),
    // Account NAMES are readable by anyone who can take a payment -- a manager
    // has to choose where the cash lands. The balances are a separate document
    // and a separate subscription, below.
    watchAccounts((accounts) => useApp.setState({ accounts })),
  )

  if (isAdmin) {
    stopData.push(
      watchUsers((users) => useApp.setState({ users })),
      watchAccountBalances((accountBalances) => useApp.setState({ accountBalances })),
      watchExpenses((expenses) => useApp.setState({ expenses })),
    )
  }
}

function stopDataSubscriptions() {
  for (const stop of stopData) stop()
  stopData = []
  roleScopedStarted = false
}

/** Called once at boot. Returns the unsubscribe for the auth listener. */
export function initApp() {
  applyTheme(useApp.getState().prefs.theme)
  return onAuthStateChanged(auth, (authUser) => {
    stopDataSubscriptions()
    useApp.setState({
      authUser,
      profile: null,
      items: [],
      parties: [],
      balances: [],
      invoices: [],
      purchases: [],
      accounts: [],
      accountBalances: [],
      expenses: [],
      dataReady: false,
    })
    if (authUser) startCommon(authUser.uid)
  })
}

export function setPrefs(patch: Partial<Prefs>) {
  const prefs = { ...useApp.getState().prefs, ...patch }
  savePrefs(prefs)
  if (patch.theme) applyTheme(patch.theme)
  useApp.setState({ prefs })
}

/** The device override wins; otherwise the shop's default. */
export function useLang(): Lang {
  const local = useApp((s) => s.prefs.lang)
  const org = useApp((s) => s.org.lang)
  return local ?? org ?? 'en'
}

/**
 * The translator, as a hook. Components call t('nav.home') and never see a
 * language code -- so adding a fourth language touches only the dictionary.
 */
export function useT() {
  return makeT(useLang())
}

/** Date formatting locale for the active language. */
export function useDateLocale(): string {
  return dateLocale(useLang())
}

export function useLineEntryMode(): LineEntryMode {
  const local = useApp((s) => s.prefs.lineEntryMode)
  const org = useApp((s) => s.org.lineEntryMode)
  return local ?? org
}

/** Account balance lookup. Empty for a manager, by design. */
export function useAccountBalance(): (accountId: string) => number {
  const balances = useApp((s) => s.accountBalances)
  const map = balanceMap(balances)
  return (accountId: string) => map.get(accountId) ?? 0
}

/** Per-variant cost lookup for the margin snapshot. */
export function useCostOf(): (itemId: string, key: string) => number {
  const costs = useApp((s) => s.costs)
  return costResolver(costs)
}

export function useBalanceOf(): (partyId: string) => number {
  const balances = useApp((s) => s.balances)
  const map = new Map(balances.map((b) => [b.partyId, b.balance]))
  return (partyId: string) => map.get(partyId) ?? 0
}
