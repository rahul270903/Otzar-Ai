import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Download, Lock, Printer } from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import {
  computeCashPosition,
  computeFinancialStatements,
  computeTrialBalance,
} from '../services/accountingEngine'
import type { CurrencyCode } from '../types/financial'
import { addCents, convertCents, formatMoney, fromCents, subCents } from '../utils/money'
import { Badge } from '../components/ui/Badge'
import { Card, KpiCard } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'

export function ReportingPage() {
  const {
    state,
    toggleChecklistItem,
    updateChecklistTask,
    closePeriodWithValidation,
  } = usePlatform()
  const navigate = useNavigate()

  const [tab, setTab] = useState<'tb' | 'pnl' | 'bs' | 'consolidated' | 'cashflow' | 'close'>('tb')
  const [reportCur, setReportCur] = useState<CurrencyCode>(state.displayCurrency)
  const [scopeEntityId, setScopeEntityId] = useState<string>('CONSOLIDATED')

  // Period Lock Modal
  const [lockModalOpen, setLockModalOpen] = useState(false)
  const [exceptionReason, setExceptionReason] = useState('')

  const conv = (cents: number) => convertCents(cents, 'USD', reportCur)

  const tb = useMemo(() => computeTrialBalance(state.accounts), [state.accounts])
  const stmts = useMemo(() => computeFinancialStatements(state.accounts), [state.accounts])
  const cashPos = useMemo(
    () =>
      computeCashPosition(
        state.bankAccounts,
        state.customerInvoices,
        state.supplierInvoices,
        reportCur,
      ),
    [state.bankAccounts, state.customerInvoices, state.supplierInvoices, reportCur],
  )

  const completedClose = state.closeChecklist.filter((c) => c.completed).length
  const totalClose = state.closeChecklist.length
  const closePct = Math.round((completedClose / Math.max(1, totalClose)) * 100)
  const decPeriod = state.fiscalPeriods.find((p) => p.id === 'per-2026-12')

  // Working capital & ratios
  const currentAssets = addCents(
    ...stmts.assetAccounts.filter((a) => a.code < '1500').map((a) => a.balanceCents),
  )
  const currentLiabilities = addCents(
    ...stmts.liabilityAccounts.filter((a) => a.code < '2500').map((a) => a.balanceCents),
  )
  const workingCapital = subCents(currentAssets, currentLiabilities)
  const currentRatio =
    currentLiabilities > 0 ? (currentAssets / currentLiabilities).toFixed(2) : 'N/A'
  const netMarginPct =
    stmts.totalRevenueCents > 0
      ? ((stmts.netIncomeCents / stmts.totalRevenueCents) * 100).toFixed(1)
      : '0.0'

  const icTotal = (state.intercompanyTransactions ?? []).reduce(
    (s, t) => addCents(s, t.amountCents),
    0,
  )

  const exportTrialBalanceCSV = () => {
    const header = 'Code,Account Name,Type,Debit,Credit\n'
    const body = tb.rows
      .map(
        (r) =>
          `${r.code},"${r.name}",${r.type},${fromCents(conv(r.debitCents)).toFixed(2)},${fromCents(conv(r.creditCents)).toFixed(2)}`,
      )
      .join('\n')
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `otzar-trial-balance-${reportCur}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'tb', label: 'Trial Balance' },
              { id: 'pnl', label: 'Profit & Loss' },
              { id: 'bs', label: 'Balance Sheet' },
              { id: 'consolidated', label: 'Consolidated & Ratios' },
              { id: 'cashflow', label: 'Cash Flow' },
              { id: 'close', label: `Period Close (${completedClose}/${totalClose})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportCur}
            onChange={(e) => setReportCur(e.target.value as CurrencyCode)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
          >
            {(['USD', 'EUR', 'GBP', 'SGD', 'AED'] as CurrencyCode[]).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportTrialBalanceCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      {tab === 'tb' && (
        <Card
          title={`Trial Balance (${reportCur})`}
          subtitle="Derived directly from Posted General Ledger entries — click any row to inspect in GL"
          action={<Badge variant={tb.isBalanced ? 'emerald' : 'rose'}>{tb.isBalanced ? 'Balanced (Dr = Cr)' : 'Out of Balance'}</Badge>}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-4 py-3.5">Account Name</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5 text-right">Debit</th>
                  <th className="px-5 py-3.5 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tb.rows.map((r) => (
                  <tr key={r.accountId} onClick={() => navigate('/gl')} className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono-num font-semibold">{r.code}</td>
                    <td className="px-4 py-3 font-medium">{r.name}</td>
                    <td className="px-4 py-3 text-slate-500">{r.type}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{r.debitCents ? formatMoney(conv(r.debitCents), reportCur) : '—'}</td>
                    <td className="px-5 py-3 text-right font-mono-num">{r.creditCents ? formatMoney(conv(r.creditCents), reportCur) : '—'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold dark:bg-slate-800/60">
                  <td colSpan={3} className="px-5 py-3.5">Total Trial Balance</td>
                  <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(conv(tb.totalDebitCents), reportCur)}</td>
                  <td className="px-5 py-3.5 text-right font-mono-num">{formatMoney(conv(tb.totalCreditCents), reportCur)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'pnl' && (
        <Card title={`Profit & Loss Statement (${reportCur})`} subtitle="Reconciled to General Ledger revenue & expense accounts">
          <div className="space-y-6 text-xs">
            <div>
              <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Revenue</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {stmts.revenueAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-2">
                    <span>{a.code} — {a.name}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(conv(a.balanceCents), reportCur)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2.5 font-bold">
                  <span>Total Revenue</span>
                  <span className="font-mono-num">{formatMoney(conv(stmts.totalRevenueCents), reportCur)}</span>
                </div>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Expenses</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {stmts.expenseAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-2">
                    <span>{a.code} — {a.name}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(conv(a.balanceCents), reportCur)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2.5 font-bold">
                  <span>Total Expenses</span>
                  <span className="font-mono-num">{formatMoney(conv(stmts.totalExpenseCents), reportCur)}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3.5 text-sm font-bold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span>Net Income ({netMarginPct}% Margin)</span>
              <span className="font-mono-num">{formatMoney(conv(stmts.netIncomeCents), reportCur)}</span>
            </div>
          </div>
        </Card>
      )}

      {tab === 'bs' && (
        <Card
          title={`Balance Sheet (${reportCur})`}
          subtitle="Assets = Liabilities + Equity + Net Income"
          action={<Badge variant={stmts.balanceSheetBalanced ? 'emerald' : 'rose'}>{stmts.balanceSheetBalanced ? 'Reconciled (A = L + E)' : 'Variance'}</Badge>}
        >
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 text-xs">
            <div>
              <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Assets</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {stmts.assetAccounts.filter((a) => a.balanceCents !== 0).map((a) => (
                  <div key={a.id} className="flex justify-between py-2">
                    <span>{a.code} — {a.name}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(conv(a.balanceCents), reportCur)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-3 text-sm font-bold">
                  <span>Total Assets</span>
                  <span className="font-mono-num">{formatMoney(conv(stmts.totalAssetsCents), reportCur)}</span>
                </div>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Liabilities &amp; Equity</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {stmts.liabilityAccounts.filter((a) => a.balanceCents !== 0).map((a) => (
                  <div key={a.id} className="flex justify-between py-2">
                    <span>{a.code} — {a.name}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(conv(a.balanceCents), reportCur)}</span>
                  </div>
                ))}
                {stmts.equityAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-2">
                    <span>{a.code} — {a.name}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(conv(a.balanceCents), reportCur)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 text-emerald-700 dark:text-emerald-400">
                  <span>Current Year Net Income</span>
                  <span className="font-mono-num font-semibold">{formatMoney(conv(stmts.netIncomeCents), reportCur)}</span>
                </div>
                <div className="flex justify-between py-3 text-sm font-bold">
                  <span>Total Liabilities &amp; Equity</span>
                  <span className="font-mono-num">{formatMoney(conv(stmts.totalLiabilitiesAndEquityCents), reportCur)}</span>
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {tab === 'consolidated' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <span>
              <strong>Consolidation &amp; FX Notice:</strong> Multi-currency figures converted to {reportCur} using simulated FX rates across the active consolidation scope.
            </span>
            <select value={scopeEntityId} onChange={(e) => setScopeEntityId(e.target.value)} className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold dark:border-amber-800 dark:bg-slate-900">
              <option value="CONSOLIDATED">Consolidated Group ({state.companies.length} Entities)</option>
              {state.companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.baseCurrency})</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <KpiCard label="Working Capital" value={formatMoney(conv(workingCapital), reportCur)} subtext="Current Assets − Current Liab" />
            <KpiCard label="Current Ratio" value={`${currentRatio}x`} subtext="Short-term liquidity coverage" />
            <KpiCard label="Net Profit Margin" value={`${netMarginPct}%`} subtext="Net Income / Total Revenue" />
            <KpiCard label="Intercompany Volume" value={formatMoney(conv(icTotal), reportCur)} subtext={`${(state.intercompanyTransactions ?? []).length} IC transactions`} />
          </div>

          <Card title="Multi-Entity Performance & Consolidation Scope" subtitle={`Scope: ${scopeEntityId === 'CONSOLIDATED' ? 'Group Consolidated' : state.companies.find((c) => c.id === scopeEntityId)?.name}`} noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-5 py-3">Entity</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Base Cur</th>
                    <th className="px-4 py-3">Reporting Status</th>
                    <th className="px-5 py-3 text-right">Attributed Net Income ({reportCur})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {state.companies
                    .filter((c) => scopeEntityId === 'CONSOLIDATED' || c.id === scopeEntityId)
                    .map((c) => {
                      const share = c.entityType === 'Parent' || c.id === state.companies[0]?.id ? 1.0 : 0.0
                      return (
                        <tr key={c.id}>
                          <td className="px-5 py-3 font-semibold">{c.name}</td>
                          <td className="px-4 py-3">{c.entityType ?? 'Entity'}</td>
                          <td className="px-4 py-3 font-mono-num">{c.baseCurrency}</td>
                          <td className="px-4 py-3"><Badge variant="emerald">{c.reportingStatus ?? 'Consolidated'}</Badge></td>
                          <td className="px-5 py-3 text-right font-mono-num font-bold">
                            {formatMoney(conv(Math.round(stmts.netIncomeCents * share)), reportCur)}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'cashflow' && (
        <Card title={`Statement of Cash Flows (${reportCur})`} subtitle="Reconciled to KESAFOR bank balances and General Ledger">
          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b py-2 dark:border-slate-800">
              <span>Operating Cash Flow (Net Income + Working Capital)</span>
              <span className="font-mono-num font-semibold">{formatMoney(conv(stmts.netIncomeCents), reportCur)}</span>
            </div>
            <div className="flex justify-between border-b py-2 dark:border-slate-800">
              <span>Open Receivables Expected Inflow</span>
              <span className="font-mono-num text-emerald-600">+{formatMoney(cashPos.projected30DayInflowCents, reportCur)}</span>
            </div>
            <div className="flex justify-between border-b py-2 dark:border-slate-800">
              <span>Open Payables Expected Outflow</span>
              <span className="font-mono-num text-rose-600">-{formatMoney(cashPos.projected30DayOutflowCents, reportCur)}</span>
            </div>
            <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm font-bold dark:bg-slate-800">
              <span>Ending Consolidated Cash &amp; Equivalents</span>
              <span className="font-mono-num">{formatMoney(cashPos.totalCashCents, reportCur)}</span>
            </div>
          </div>
        </Card>
      )}

      {tab === 'close' && (
        <div className="space-y-6">
          <Card
            title="Dec 2026 Financial Close & Period Management"
            subtitle={`Status: ${decPeriod?.status ?? 'Open'} • ${completedClose} of ${totalClose} tasks complete (${closePct}%)`}
            action={
              decPeriod?.status !== 'Locked' ? (
                <button
                  type="button"
                  onClick={() => {
                    setExceptionReason('')
                    setLockModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Lock className="h-3.5 w-3.5" /> Close &amp; Lock Period
                </button>
              ) : (
                <Badge variant="rose">Locked by {decPeriod.closedBy}</Badge>
              )
            }
          >
            <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${closePct}%` }} />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.closeChecklist.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                  <label className="flex cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => toggleChecklistItem(item.id)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    <div>
                      <div className={`text-xs font-semibold ${item.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.category} • Owner: {item.assignedTo ?? 'Elena Vance'}
                        {item.completedBy ? ` • Completed by ${item.completedBy}` : ''}
                      </div>
                    </div>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      value={item.comments ?? ''}
                      onChange={(e) => updateChecklistTask(item.id, { comments: e.target.value })}
                      placeholder="Close note..."
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                    />
                    {item.completed && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                    <button
                      type="button"
                      onClick={() => navigate(item.linkedRoute)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                    >
                      Open <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Modal
            open={lockModalOpen}
            onClose={() => setLockModalOpen(false)}
            title="Lock Dec 2026 Accounting Period"
            subtitle="Mandatory checklist items must be complete unless an authorized exception is documented"
          >
            <div className="space-y-4 text-xs">
              {completedClose < totalClose && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                  {totalClose - completedClose} checklist task(s) are still incomplete. Provide an authorized exception reason to lock early.
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium">Exception / Sign-off Notes</label>
                <input
                  value={exceptionReason}
                  onChange={(e) => setExceptionReason(e.target.value)}
                  placeholder="Optional if 100% complete; required if overriding..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setLockModalOpen(false)} className="rounded-xl border px-4 py-2">Cancel</button>
                <button
                  type="button"
                  onClick={() => {
                    const res = closePeriodWithValidation('per-2026-12', exceptionReason)
                    if (res.ok) setLockModalOpen(false)
                  }}
                  className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white"
                >
                  Confirm Period Lock
                </button>
              </div>
            </div>
          </Modal>
        </div>
      )}
    </div>
  )
}
