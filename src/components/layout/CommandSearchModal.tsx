import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, FileText, Landmark, Search, Sparkles, Users, Wallet } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { formatMoney } from '../../utils/money'

const ROUTE_ITEMS = [
  { label: 'Executive Finance Dashboard', path: '/', category: 'Module' },
  { label: 'General Ledger & Chart of Accounts', path: '/gl', category: 'Module' },
  { label: 'Accounts Payable', path: '/ap', category: 'Module' },
  { label: 'Accounts Receivable', path: '/ar', category: 'Module' },
  { label: 'Banking & Reconciliation', path: '/banking', category: 'Module' },
  { label: 'KESAFOR Ai — Treasury Management', path: '/kesafor', category: 'Treasury' },
  { label: 'AI Finance Intelligence', path: '/ai', category: 'AI' },
  { label: 'Financial Close & Reporting', path: '/reporting', category: 'Reporting' },
  { label: 'Governance & Controls', path: '/governance', category: 'Governance' },
  { label: 'Company & Platform Settings', path: '/settings', category: 'Settings' },
  { label: 'External Integrations & Connectivity', path: '/integrations', category: 'Settings' },
]

export function CommandSearchModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const { state } = usePlatform()

  const handleClose = () => {
    setQuery('')
    onClose()
  }

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const items: Array<{ id: string; title: string; subtitle: string; path: string; badge: string; icon: 'route' | 'gl' | 'bank' | 'party' | 'ai' }> = []

    for (const r of ROUTE_ITEMS) {
      if (!q || r.label.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)) {
        items.push({ id: `r-${r.path}`, title: r.label, subtitle: r.path, path: r.path, badge: r.category, icon: r.category === 'Treasury' ? 'bank' : r.category === 'AI' ? 'ai' : 'route' })
      }
    }

    if (q) {
      for (const acc of state.accounts) {
        if (acc.code.includes(q) || acc.name.toLowerCase().includes(q)) {
          items.push({ id: acc.id, title: `${acc.code} — ${acc.name}`, subtitle: `${acc.type} • ${formatMoney(acc.balanceCents, acc.currency)}`, path: '/gl', badge: 'Account', icon: 'gl' })
        }
      }
      for (const je of state.journalEntries) {
        if (je.entryNumber.toLowerCase().includes(q) || je.memo.toLowerCase().includes(q)) {
          items.push({ id: je.id, title: `${je.entryNumber} — ${je.memo}`, subtitle: `${je.status} • ${formatMoney(je.totalDebitCents)}`, path: '/gl', badge: 'Journal', icon: 'gl' })
        }
      }
      for (const sup of state.suppliers) {
        if (sup.name.toLowerCase().includes(q)) {
          items.push({ id: sup.id, title: sup.name, subtitle: `Supplier • ${sup.code}`, path: '/ap', badge: 'Supplier', icon: 'party' })
        }
      }
      for (const cus of state.customers) {
        if (cus.name.toLowerCase().includes(q)) {
          items.push({ id: cus.id, title: cus.name, subtitle: `Customer • ${cus.code}`, path: '/ar', badge: 'Customer', icon: 'party' })
        }
      }
      for (const bank of state.bankAccounts) {
        if (bank.name.toLowerCase().includes(q) || bank.bankName.toLowerCase().includes(q)) {
          items.push({ id: bank.id, title: bank.name, subtitle: `${bank.bankName} • ${formatMoney(bank.bankBalanceCents, bank.currency)}`, path: '/kesafor', badge: 'KESAFOR Bank', icon: 'bank' })
        }
      }
    }

    return items.slice(0, 12)
  }, [query, state])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-20 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules, GL accounts, journals, suppliers, customers, KESAFOR banks..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <kbd className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            ESC
          </kbd>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No matching records or modules found.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(item.path)
                  handleClose()
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/70"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {item.icon === 'bank' ? (
                      <Landmark className="h-4 w-4 text-emerald-600" />
                    ) : item.icon === 'gl' ? (
                      <FileText className="h-4 w-4" />
                    ) : item.icon === 'party' ? (
                      <Users className="h-4 w-4" />
                    ) : item.icon === 'ai' ? (
                      <Sparkles className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Wallet className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {item.badge}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
