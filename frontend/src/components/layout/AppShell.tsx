import {
  Activity,
  BookOpen,
  Box,
  BrainCircuit,
  ClipboardList,
  Globe,
  Home,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  User,
  WifiOff,
  X,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useI18n, type AppLocale } from '../../context/I18nContext'
import { useReports } from '../../context/ReportsContext'
import { cn } from '../../utils/cn'
import { CivicAgentDrawer } from '../agent/CivicAgentDrawer'
import { NotificationBell } from '../notifications/NotificationBell'
import { Button } from '../ui/Button'
import { ThemeToggle } from '../ui/ThemeToggle'

interface NavItem {
  labelKey: string
  to: string
  icon: typeof LayoutDashboard
  badge?: string
  adminOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { labelKey: 'nav.citizen', to: '/citizen', icon: User },
  { labelKey: 'nav.admin', to: '/admin', icon: LayoutDashboard, adminOnly: true },
  { labelKey: 'nav.map', to: '/map', icon: Map },
  { labelKey: 'nav.globe', to: '/globe', icon: Globe, badge: '3D' },
  { labelKey: 'nav.digitalTwin', to: '/digital-twin', icon: Box },
  { labelKey: 'nav.reports', to: '/reports', icon: ClipboardList, adminOnly: true },
  { labelKey: 'nav.analytics', to: '/analytics', icon: Activity, adminOnly: true },
  { labelKey: 'nav.intelligence', to: '/intelligence', icon: BrainCircuit, badge: 'Beta', adminOnly: true },
  { labelKey: 'nav.guide', to: '/guide', icon: BookOpen },
]

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user, logout } = useAuth()
  const { locale, setLocale, t } = useI18n()
  const {
    activeRole,
    setActiveRole,
    setIsNewReportOpen,
    reports,
    isOnline,
    isBackendOffline,
    backendError,
    refreshReports,
    isLoadingReports,
  } = useReports()
  const location = useLocation()
  const navigate = useNavigate()

  // Keep role state synchronized with the authenticated account
  useEffect(() => {
    if (user && user.role !== activeRole) {
      setActiveRole(user.role)
    }
  }, [user, activeRole, setActiveRole])

  const effectiveRole = user?.role ?? activeRole
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || effectiveRole === 'admin'
  )

  const openCount = reports.filter(
    (r) => r.status === 'open' || r.status === 'triaged' || r.status === 'in_progress'
  ).length

  const currentNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to))

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="relative flex min-h-screen overflow-x-clip">
      {/* Floating 3D Liquid Glass Spheres behind the transparent UI */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="glass-sphere-3d animate-float-slow absolute -top-24 left-12 h-80 w-80 rounded-full" />
        <div
          className="glass-sphere-3d animate-float-slow absolute top-1/3 -right-24 h-96 w-96 rounded-full"
          style={{ animationDelay: '-4s' }}
        />
        <div
          className="glass-sphere-3d animate-float-slow absolute -bottom-24 left-1/3 h-64 w-64 rounded-full"
          style={{ animationDelay: '-8s' }}
        />
      </div>

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-indigo-950/25 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Floating Liquid Glass Sidebar — distinct identity for Admin vs Citizen */}
      <aside
        className={cn(
          'liquid-glass-strong fixed inset-y-3 left-3 z-40 flex w-64 flex-col rounded-3xl transition-transform duration-250 lg:sticky lg:top-4 lg:bottom-4 lg:my-4 lg:ml-4 lg:h-[calc(100vh-2rem)] lg:translate-x-0',
          effectiveRole === 'admin'
            ? 'ring-1 ring-cyan-400/25'
            : 'ring-1 ring-emerald-400/25',
          sidebarOpen ? 'translate-x-0' : '-translate-x-[115%]'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/60 px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <div
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-2xl text-white shadow-md',
                effectiveRole === 'admin'
                  ? 'bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500'
                  : 'bg-gradient-to-br from-emerald-500 to-teal-500'
              )}
            >
              {effectiveRole === 'admin' ? (
                <ShieldCheck className="h-4.5 w-4.5" />
              ) : (
                <Radio className="h-4.5 w-4.5" />
              )}
            </div>
            <div>
              <span className="block font-display text-sm font-bold tracking-tight text-slate-900">
                CivicSignal AI
              </span>
              <span
                className={cn(
                  'block text-[10px] font-bold tracking-wider uppercase',
                  effectiveRole === 'admin' ? 'text-cyan-600' : 'text-emerald-600'
                )}
              >
                {effectiveRole === 'admin' ? 'Admin Command Center' : 'Citizen Portal'}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-white/70 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Signed-in Account Badge */}
        <div className="px-4 pt-4">
          {user ? (
            <div
              className={cn(
                'flex items-center gap-2.5 rounded-2xl border p-2.5 backdrop-blur-xl',
                user.role === 'admin'
                  ? 'border-cyan-300/35 bg-cyan-500/10'
                  : 'border-emerald-300/35 bg-emerald-500/10'
              )}
            >
              <div
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm',
                  user.role === 'admin'
                    ? 'bg-gradient-to-br from-indigo-500 to-cyan-500'
                    : 'bg-gradient-to-br from-emerald-500 to-teal-500'
                )}
              >
                {user.role === 'admin' ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <User className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">{user.fullName}</p>
                <p
                  className={cn(
                    'truncate font-mono text-[10px] font-semibold',
                    user.role === 'admin' ? 'text-cyan-700' : 'text-emerald-700'
                  )}
                >
                  {user.loginId} · {user.role === 'admin' ? 'COMMAND ACCESS' : 'COMMUNITY'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="cursor-pointer rounded-full p-1.5 text-slate-500 transition-colors hover:bg-white/80 hover:text-rose-600"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link to="/login">
              <Button variant="secondary" size="sm" className="w-full">
                Sign In (Citizen / Admin)
              </Button>
            </Link>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1.5 px-3 py-4">
          <p className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-500/80 uppercase">
            Workspace
          </p>
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'liquid-nav-active text-indigo-700'
                      : 'border-transparent text-slate-600 hover:border-white/70 hover:bg-white/45 hover:text-slate-900'
                  )
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {t(item.labelKey)}
                </span>
                {item.to === '/reports' && (
                  <span
                    title={`${openCount} open / active reports (of ${reports.length} total; excludes resolved & dismissed)`}
                    className="rounded-full border border-white/80 bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {openCount} open
                  </span>
                )}
                {item.badge && (
                  <span className="rounded-full border border-violet-200/70 bg-violet-100/75 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}

          <div className="pt-4">
            <p className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-500/80 uppercase">
              Public
            </p>
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-2.5 rounded-2xl border border-transparent px-3.5 py-2.5 text-sm font-medium text-slate-600 transition-all hover:border-white/70 hover:bg-white/45 hover:text-slate-900"
            >
              <Home className="h-4 w-4" />
              {t('nav.landing')}
            </Link>
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 px-4 pt-4 sm:px-6 lg:px-8">
          <div
            className={cn(
              'liquid-glass mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 rounded-3xl px-4 sm:px-6',
              effectiveRole === 'admin'
                ? 'ring-1 ring-cyan-400/20'
                : 'ring-1 ring-emerald-400/20'
            )}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="liquid-glass-subtle cursor-pointer rounded-full p-2 text-slate-600 hover:bg-white/80 lg:hidden"
                aria-label="Open sidebar"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                    {currentNav ? t(currentNav.labelKey) : 'CivicSignal AI'}
                  </h1>
                  <span
                    className={cn(
                      'hidden rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase sm:inline-flex',
                      effectiveRole === 'admin'
                        ? 'border-cyan-300/50 bg-cyan-500/12 text-cyan-700'
                        : 'border-emerald-300/50 bg-emerald-500/12 text-emerald-700'
                    )}
                  >
                    {effectiveRole === 'admin' ? 'Admin Console' : 'Citizen Hub'}
                  </span>
                </div>
                <p className="hidden text-xs text-slate-600/85 sm:block">
                  {effectiveRole === 'admin'
                    ? 'Elevated Municipal Operations · Full RBAC & Exact Coordinates'
                    : 'Community Reporting Workspace · Privacy-Protected Coordinates'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!isOnline && (
                <span className="hidden items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 sm:inline-flex">
                  <WifiOff className="h-3.5 w-3.5" />
                  Offline
                </span>
              )}

              {/* Multilingual Switcher (EN / ಕನ್ನಡ / हिन्दी) */}
              <div className="liquid-glass-subtle hidden items-center gap-0.5 rounded-full p-0.5 sm:flex">
                <Globe className="mx-1.5 h-3.5 w-3.5 text-indigo-600" />
                {(['en', 'kn', 'hi'] as AppLocale[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLocale(code)}
                    className={cn(
                      'cursor-pointer rounded-full px-2 py-1 text-[11px] font-semibold transition-all',
                      locale === code
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {code === 'en' ? 'EN' : code === 'kn' ? 'ಕನ್ನಡ' : 'हिन्दी'}
                  </button>
                ))}
              </div>

              <ThemeToggle />
              <NotificationBell />
              {effectiveRole !== 'admin' && (
                <Button size="sm" onClick={() => setIsNewReportOpen(true)}>
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">{t('btn.report')}</span>
                  <span className="sm:hidden">Report</span>
                </Button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-4 sm:p-6 lg:p-8">
          {(isBackendOffline || backendError) && (
            <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/75 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="font-semibold">
                  {isBackendOffline
                    ? 'Backend Offline – reports cannot currently be loaded or saved.'
                    : backendError}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshReports()}
                disabled={isLoadingReports}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isLoadingReports && 'animate-spin')} />
                Retry Connection
              </Button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Global Floating Civic AI Agent */}
      <CivicAgentDrawer />
    </div>
  )
}
