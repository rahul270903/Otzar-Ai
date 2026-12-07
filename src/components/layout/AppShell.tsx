import React, { useEffect, useMemo, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  Coins,
  CreditCard,
  Landmark,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Plug,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store as StoreIcon,
  Sun,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { ToastContainer } from '../ui/ToastContainer'
import { AICopilotDrawer } from '../ai/AICopilotDrawer'
import { CommandSearchModal } from './CommandSearchModal'

interface NavItem {
  label: string
  path: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string
  isKesafor?: boolean
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Core Finance',
    items: [
      { label: 'Executive Dashboard', path: '/', icon: LayoutDashboard },
      { label: 'General Ledger', path: '/gl', icon: BookOpen },
      { label: 'Accounts Payable', path: '/ap', icon: CreditCard },
      { label: 'Accounts Receivable', path: '/ar', icon: Receipt },
      { label: 'Banking & Recon', path: '/banking', icon: ArrowLeftRight },
    ],
  },
  {
    title: 'Treasury Workspace',
    items: [
      {
        label: 'KESAFOR Ai',
        path: '/kesafor',
        icon: Landmark,
        badge: 'TREASURY',
        isKesafor: true,
      },
    ],
  },
  {
    title: 'Commerce & Sales',
    items: [
      { label: 'POS Terminal', path: '/pos', icon: ShoppingCart },
      { label: 'Products & Catalog', path: '/pos/products', icon: Package },
      { label: 'Inventory Management', path: '/pos/inventory', icon: Boxes },
      { label: 'Sales & Transactions', path: '/pos/sales', icon: ShoppingBag },
      { label: 'Customers & Loyalty', path: '/pos/customers', icon: Award },
      { label: 'Stores & Registers', path: '/pos/stores', icon: StoreIcon },
      { label: 'Cash Management', path: '/pos/cash', icon: Coins },
      { label: 'Sales Analytics', path: '/pos/analytics', icon: TrendingUp },
    ],
  },
  {
    title: 'Intelligence & Close',
    items: [
      { label: 'AI Finance Intelligence', path: '/ai', icon: Sparkles },
      { label: 'Close & Reporting', path: '/reporting', icon: BarChart3 },
      { label: 'Governance & Controls', path: '/governance', icon: ShieldCheck },
      { label: 'Integrations & APIs', path: '/integrations', icon: Plug },
      { label: 'Company & Settings', path: '/settings', icon: Settings },
    ],
  },
]

const PAGE_TITLES: Record<string, { title: string; breadcrumb: string }> = {
  '/': { title: 'Executive Finance Dashboard', breadcrumb: 'OTZAR Ai / Overview' },
  '/gl': { title: 'General Ledger & Chart of Accounts', breadcrumb: 'OTZAR Ai / Accounting / General Ledger' },
  '/ap': { title: 'Accounts Payable', breadcrumb: 'OTZAR Ai / Subledgers / Accounts Payable' },
  '/ar': { title: 'Accounts Receivable', breadcrumb: 'OTZAR Ai / Subledgers / Accounts Receivable' },
  '/banking': { title: 'Banking & Reconciliation', breadcrumb: 'OTZAR Ai / Cash / Banking & Recon' },
  '/kesafor': { title: 'KESAFOR Ai — Treasury Management', breadcrumb: 'OTZAR Ai / KESAFOR Ai / Treasury Workspace' },
  '/pos': { title: 'POS Terminal', breadcrumb: 'OTZAR Ai / Commerce & Sales / POS Terminal' },
  '/pos/products': { title: 'Products & Catalog', breadcrumb: 'OTZAR Ai / Commerce & Sales / Products' },
  '/pos/inventory': { title: 'Inventory Management', breadcrumb: 'OTZAR Ai / Commerce & Sales / Inventory' },
  '/pos/sales': { title: 'Sales & Transactions', breadcrumb: 'OTZAR Ai / Commerce & Sales / Sales' },
  '/pos/customers': { title: 'Customers & Loyalty', breadcrumb: 'OTZAR Ai / Commerce & Sales / Customers' },
  '/pos/stores': { title: 'Stores, Registers & Promotions', breadcrumb: 'OTZAR Ai / Commerce & Sales / Stores' },
  '/pos/cash': { title: 'POS Cash Management', breadcrumb: 'OTZAR Ai / Commerce & Sales / Cash Management' },
  '/pos/analytics': { title: 'Commerce Sales Analytics', breadcrumb: 'OTZAR Ai / Commerce & Sales / Analytics' },
  '/ai': { title: 'AI Finance Intelligence', breadcrumb: 'OTZAR Ai / Intelligence / AI Workspace' },
  '/reporting': { title: 'Financial Close & Reporting', breadcrumb: 'OTZAR Ai / Reporting / Statements & Close' },
  '/governance': { title: 'Governance, Risk & Controls', breadcrumb: 'OTZAR Ai / Governance / Approvals & Audit' },
  '/integrations': { title: 'External Integrations & Connectivity', breadcrumb: 'OTZAR Ai / Administration / Integrations' },
  '/settings': { title: 'Company & Platform Settings', breadcrumb: 'OTZAR Ai / Administration / Settings' },
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    state,
    activeCompany,
    activeUser,
    switchCompany,
    switchUser,
    setTheme,
  } = usePlatform()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [copilotOpen, setCopilotOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const pageMeta = PAGE_TITLES[location.pathname] ?? {
    title: 'OTZAR Ai',
    breadcrumb: 'OTZAR Ai',
  }

  const pendingApprovalsCount = useMemo(
    () => state.approvals.filter((a) => a.status === 'Pending').length,
    [state.approvals],
  )
  const pendingAICount = useMemo(
    () => state.aiRecommendations.filter((r) => r.status === 'PendingReview').length,
    [state.aiRecommendations],
  )
  const totalNotifs = pendingApprovalsCount + pendingAICount

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-gradient-to-b from-[#060F1D] via-[#0A1628] to-[#0D1E36] text-slate-200">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 text-sm font-extrabold tracking-tight text-slate-950 shadow-lg shadow-emerald-500/25 ring-1 ring-white/20">
            OZ
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold tracking-tight text-white">
                  OTZAR Ai
                </span>
              </div>
              <p className="truncate text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                Enterprise Finance
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="mb-2 flex items-center gap-2 px-2.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                <span>{group.title}</span>
                <span className="h-px flex-1 bg-white/5" />
              </div>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/' || item.path === '/pos'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `group relative flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition-all duration-150 ${
                        isActive
                          ? item.isKesafor
                            ? 'bg-gradient-to-r from-emerald-500/25 via-teal-500/15 to-transparent text-white shadow-sm ring-1 ring-emerald-400/40'
                            : 'bg-gradient-to-r from-white/12 to-white/5 text-white shadow-2xs ring-1 ring-white/10'
                          : item.isKesafor
                            ? 'border border-emerald-500/25 bg-emerald-950/30 text-emerald-300 hover:border-emerald-400/40 hover:bg-emerald-900/40 hover:text-emerald-200'
                            : 'text-slate-300 hover:translate-x-0.5 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-emerald-400" />
                        )}
                        <div className="flex items-center gap-3 overflow-hidden">
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              isActive
                                ? 'text-emerald-400'
                                : item.isKesafor
                                  ? 'text-emerald-400'
                                  : 'text-slate-400 group-hover:text-emerald-300'
                            }`}
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </div>
                        {!collapsed && item.badge && (
                          <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
                            {item.badge}
                          </span>
                        )}
                        {!collapsed && item.path === '/governance' && pendingApprovalsCount > 0 && (
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
                            {pendingApprovalsCount}
                          </span>
                        )}
                        {!collapsed && item.path === '/ai' && pendingAICount > 0 && (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                            {pendingAICount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Immersive Active Session & Entity Footer */}
      {!collapsed && (
        <div className="border-t border-white/10 p-3">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] backdrop-blur-xs">
            <div className="flex items-center justify-between">
              <span className="truncate font-semibold text-white">{activeUser.name}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {activeUser.role}
              </span>
            </div>
            <p className="mt-1 truncate text-[10px] text-slate-400">
              {activeCompany.name} ({activeCompany.baseCurrency})
            </p>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden shrink-0 transition-all duration-200 lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {pageMeta.breadcrumb}
                </div>
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-base dark:text-white">
                    {pageMeta.title}
                  </h1>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {/* Global Search */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Search...</span>
                <kbd className="hidden rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-400 shadow-2xs md:inline dark:bg-slate-900">
                  ⌘K
                </kbd>
              </button>

              {/* Company Selector */}
              <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 xl:flex dark:border-slate-700 dark:bg-slate-800">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                <select
                  value={state.activeCompanyId}
                  onChange={(e) => switchCompany(e.target.value)}
                  aria-label="Select company"
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none dark:text-slate-200"
                >
                  {state.companies.map((c) => (
                    <option key={c.id} value={c.id} className="dark:bg-slate-900">
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Active User / Role Switcher */}
              <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 lg:flex dark:border-slate-700 dark:bg-slate-800">
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                <select
                  value={state.activeUserId}
                  onChange={(e) => switchUser(e.target.value)}
                  aria-label="Switch active user role"
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none dark:text-slate-200"
                >
                  {state.users.map((u) => (
                    <option key={u.id} value={u.id} className="dark:bg-slate-900">
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {totalNotifs > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                      {totalNotifs}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                    <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="text-xs font-semibold">Notifications</span>
                      <span className="text-[11px] text-slate-500">{totalNotifs} active</span>
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
                      {state.approvals
                        .filter((a) => a.status === 'Pending')
                        .map((a) => (
                          <div
                            key={a.id}
                            className="rounded-lg bg-amber-50/70 p-2.5 dark:bg-amber-950/30"
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {a.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              Requires {a.requiredRole} approval
                            </div>
                          </div>
                        ))}
                      {state.aiRecommendations
                        .filter((r) => r.status === 'PendingReview')
                        .slice(0, 3)
                        .map((r) => (
                          <div
                            key={r.id}
                            className="rounded-lg bg-emerald-50/70 p-2.5 dark:bg-emerald-950/30"
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {r.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                              AI Confidence: {r.confidence}%
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={() => setTheme(state.theme === 'light' ? 'dark' : 'light')}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Toggle theme"
              >
                {state.theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>

              {/* AI Copilot Trigger */}
              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:from-emerald-700 hover:to-teal-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">OTZAR Copilot</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">{children}</main>
      </div>

      <CommandSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AICopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <ToastContainer />
    </div>
  )
}
