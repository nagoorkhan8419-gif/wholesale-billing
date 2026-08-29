import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import AppShell from './components/AppShell'
import LoginScreen from './features/auth/LoginScreen'
import BillScreen from './features/billing/BillScreen'
import SalesListScreen from './features/billing/SalesListScreen'
import StockScreen from './features/stock/StockScreen'
import ProductEditor from './features/stock/ProductEditor'
import PartiesScreen from './features/parties/PartiesScreen'
import PartyEditor from './features/parties/PartyEditor'
import PartyDetailScreen from './features/parties/PartyDetailScreen'
import PendingScreen from './features/pending/PendingScreen'
import AccountsScreen from './features/accounts/AccountsScreen'
import ExpensesScreen from './features/expenses/ExpensesScreen'
import DashboardScreen from './features/dashboard/DashboardScreen'
import ManagerTodayScreen from './features/dashboard/ManagerTodayScreen'
import SettingsScreen from './features/settings/SettingsScreen'
import MoreScreen from './features/settings/MoreScreen'
import BackupScreen from './features/settings/BackupScreen'
import UsersScreen from './features/settings/UsersScreen'
import ImportScreen from './features/imports/ImportScreen'
import InvoicePrintScreen from './features/print/InvoicePrintScreen'
import PurchaseListScreen from './features/billing/PurchaseListScreen'
import { useApp } from './store'
import { can } from './data/users'

export default function App() {
  const authUser = useApp((s) => s.authUser)
  const profile = useApp((s) => s.profile)
  const navigate = useNavigate()
  const wasSignedOut = useRef(false)

  /*
   * Land on the role's first tab after an actual sign-in.
   *
   * Signing out leaves the URL wherever it was, so the next person to sign in
   * used to arrive on that stale screen -- a manager signing in after the owner
   * had been in Settings landed somewhere they cannot use. Only a genuine
   * signed-out -> signed-in transition redirects; restoring a session on
   * reload still keeps whatever page was open.
   */
  useEffect(() => {
    if (authUser === null) {
      wasSignedOut.current = true
      return
    }
    if (authUser && profile && wasSignedOut.current) {
      wasSignedOut.current = false
      navigate(profile.role === 'admin' ? '/dashboard' : '/today', { replace: true })
    }
  }, [authUser, profile, navigate])

  // undefined means Firebase has not yet restored the session -- showing the
  // login form here would flash it at an already-signed-in user on every launch.
  if (authUser === undefined) return <Splash label="Starting…" />
  if (authUser === null) return <LoginScreen />
  if (!profile) return <Splash label="Loading your profile…" />
  if (!profile.active) {
    return <Splash label="This account has been switched off. Ask the owner to turn it back on." />
  }

  const isAdmin = can.viewDashboard(profile)
  /** Each role's first tab, so signing in always lands somewhere they can use. */
  const HOME = isAdmin ? '/dashboard' : '/today'
  /** Owner-only routes redirect rather than render a locked screen. */
  const ownerOnly = (element: React.ReactElement) =>
    isAdmin ? element : <Navigate to={HOME} replace />

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to={HOME} replace />} />

        <Route path="/bill" element={<BillScreen direction="sale" />} />
        <Route path="/purchase" element={<BillScreen direction="purchase" />} />
        <Route path="/invoices" element={<SalesListScreen />} />
        <Route path="/invoices/:id" element={<InvoicePrintScreen />} />
        <Route path="/purchases" element={<PurchaseListScreen />} />
        <Route path="/purchases/:id" element={<InvoicePrintScreen kind="purchase" />} />

        <Route path="/stock" element={<StockScreen />} />
        <Route path="/stock/new" element={<ProductEditor />} />
        <Route path="/stock/:id" element={<ProductEditor />} />

        <Route path="/parties" element={<PartiesScreen />} />
        <Route path="/parties/new" element={<PartyEditor />} />
        <Route path="/parties/:id" element={<PartyDetailScreen />} />
        <Route path="/parties/:id/edit" element={<PartyEditor />} />

        <Route path="/pending" element={<PendingScreen />} />
        <Route path="/more" element={<MoreScreen />} />

        <Route path="/today" element={<ManagerTodayScreen />} />
        <Route path="/dashboard" element={ownerOnly(<DashboardScreen />)} />
        <Route path="/accounts" element={ownerOnly(<AccountsScreen />)} />
        <Route path="/expenses" element={ownerOnly(<ExpensesScreen />)} />
        <Route path="/settings" element={ownerOnly(<SettingsScreen />)} />
        <Route path="/users" element={ownerOnly(<UsersScreen />)} />
        <Route path="/backup" element={ownerOnly(<BackupScreen />)} />
        <Route path="/import" element={ownerOnly(<ImportScreen />)} />

        <Route path="*" element={<Navigate to={HOME} replace />} />
      </Routes>
    </AppShell>
  )
}

function Splash({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center text-[15px] text-ink-2">
      {label}
    </div>
  )
}
