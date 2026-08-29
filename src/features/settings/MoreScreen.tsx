import { useNavigate } from 'react-router-dom'
import { Button, SectionLabel } from '../../components/ui'
import { can } from '../../data/users'
import { signOut } from '../../data/auth'
import { useApp } from '../../store'

/** The manager's "Me" tab and the owner's "More" tab are the same screen with
 *  a different list -- the entries an owner sees simply are not built into the
 *  manager's list. */
export default function MoreScreen() {
  const navigate = useNavigate()
  const profile = useApp((s) => s.profile)
  const org = useApp((s) => s.org)
  const sync = useApp((s) => s.sync)
  const isAdmin = can.viewDashboard(profile)

  const adminLinks = [
    { to: '/parties', label: 'Customers & suppliers' },
    { to: '/purchases', label: 'Purchase bills' },
    { to: '/accounts', label: 'Accounts & cash' },
    { to: '/expenses', label: 'Expenses' },
    { to: '/import', label: 'Import from a sheet' },
    { to: '/backup', label: 'Backup & export' },
    { to: '/users', label: 'Users & roles' },
    { to: '/settings', label: 'Settings' },
  ]
  const managerLinks = [
    { to: '/bill', label: 'New sale bill' },
    { to: '/purchase', label: 'New purchase bill' },
    { to: '/purchases', label: 'Purchase bills' },
    { to: '/parties', label: 'Customers & suppliers' },
    { to: '/stock/new', label: 'Add a product' },
  ]

  return (
    <div className="pb-8">
      <div className="bg-surface px-4 py-4">
        <div className="cond text-[20px] font-bold text-ink">{profile?.displayName}</div>
        <div className="text-[13px] text-ink-2">
          {isAdmin ? 'Owner' : 'Manager'} · {org.name}
        </div>
      </div>

      <SectionLabel>go to</SectionLabel>
      {(isAdmin ? adminLinks : managerLinks).map((l) => (
        <button
          key={l.to}
          onClick={() => navigate(l.to)}
          className="flex w-full items-center justify-between border-b border-hairline bg-surface px-4 py-3.5 text-left active:bg-sunken"
        >
          <span className="text-[15px] text-ink">{l.label}</span>
          <span className="text-ink-3">›</span>
        </button>
      ))}

      {!isAdmin && (
        <p className="px-4 py-4 text-[13px] text-ink-3">
          Dashboard, profit, margins, stock value, shop-wide totals, expenses and
          accounts are the owner's. Those screens are not part of your app.
        </p>
      )}

      <SectionLabel>this device</SectionLabel>
      <div className="px-4 text-[13px] text-ink-2">
        <div className="py-1">
          Sync: {sync === 'synced' ? 'everything uploaded' : 'saved here, waiting to upload'}
        </div>
      </div>

      <div className="px-4 pt-6">
        <Button variant="ghost" className="w-full" onClick={() => signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  )
}
