import { NavLink, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useApp, useT } from '../store'
import { can } from '../data/users'
import { signOut } from '../data/auth'
import SyncBadge from './SyncBadge'
import UpdateToast from './UpdateToast'
import LanguageSwitch from './LanguageSwitch'
import PendingWritesBanner from './PendingWritesBanner'

/**
 * The manager gets four tabs, not five with one greyed out. Their app is
 * genuinely smaller -- the screens they may not see do not exist here.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const profile = useApp((s) => s.profile)
  const org = useApp((s) => s.org)
  const navigate = useNavigate()
  const t = useT()
  const isAdmin = can.viewDashboard(profile)

  /*
   * The manager's app is smaller, not locked: it carries billing, purchases,
   * stock and collections, and simply has no dashboard, money or settings
   * screens to grey out.
   */
  const tabs = isAdmin
    ? [
        { to: '/dashboard', label: t('nav.home'), icon: '◇' },
        { to: '/invoices', label: t('nav.bills'), icon: '▤' },
        { to: '/stock', label: t('nav.stock'), icon: '▦' },
        { to: '/pending', label: t('nav.pending'), icon: '◷' },
        { to: '/more', label: t('nav.more'), icon: '≡' },
      ]
    : [
        { to: '/today', label: t('nav.today'), icon: '◇' },
        { to: '/invoices', label: t('nav.bills'), icon: '▤' },
        { to: '/stock', label: t('nav.stock'), icon: '▦' },
        { to: '/pending', label: t('nav.collect'), icon: '◷' },
        { to: '/more', label: t('nav.me'), icon: '≡' },
      ]

  return (
    <div className="flex h-full flex-col bg-app">
      <header className="no-print flex items-center justify-between border-b border-hairline bg-surface px-4 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-ink">{org.name}</div>
          <SyncBadge />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LanguageSwitch />
          <button
            onClick={() => navigate(isAdmin ? '/settings' : '/more')}
            className="text-[13px] text-ink-2"
          >
            {profile?.displayName?.split(' ')[0] ?? 'Me'}
          </button>
        </div>
      </header>

      <PendingWritesBanner />

      <main className="min-h-0 flex-1 overflow-y-auto pb-20">{children}</main>

      <nav className="no-print fixed inset-x-0 bottom-0 flex border-t border-hairline bg-surface">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
                isActive ? 'text-accent' : 'text-ink-3'
              }`
            }
          >
            <span className="text-[16px] leading-none">{t.icon}</span>
            {t.label}
          </NavLink>
        ))}
      </nav>

      <UpdateToast />
    </div>
  )
}

export { signOut }
