import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowUpRight,
  Calendar,
  Coins,
  Landmark,
  Scale,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import { usePos } from '../store/PosContext'
import {
  computeCashPosition,
  computeFinancialStatements,
  computeTreasuryAlerts,
  generateTreasuryForecast,
} from '../services/accountingEngine'
import type { CurrencyCode } from '../types/financial'
import { convertCents, formatMoney, fromCents, subCents } from '../utils/money'
import { Badge, statusVariant } from '../components/ui/Badge'
import { Card, KpiCard } from '../components/ui/Card'

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'SGD', 'AED']

export function DashboardPage() {
  const { state, activeUser, setDisplayCurrency, actOnAIRecommendation } = usePlatform()
  const { posState } = usePos()
  const navigate = useNavigate()
  const [dateRange, setDateRange] = useState<'MTD' | 'QTD' | 'YTD'>('QTD')
  const posSalesTotalCents = posState.sales
    .filter((s) => s.status !== 'Voided')
    .reduce((sum, s) => sum + s.totalCents, 0)

  const pendingApprovals = state.approvals.filter((a) => a.status === 'Pending' || a.status === 'UnderReview').length

  const roleFocus = useMemo(() => {
    switch (activeUser.role) {
      case 'Controller':
        return {
          title: 'Controllership & Period Close Workspace',
          summary: `${pendingApprovals} approval(s) awaiting sign-off • Trial Balance & close controls active.`,
          ctaLabel: 'Review Pending Approvals',
          ctaPath: '/governance',
        }
      case 'TreasuryManager':
        return {
          title: 'KESAFOR Liquidity & Cash Concentration Focus',
          summary: `${state.bankAccounts.length} connected bank accounts • Monitor cash sweeps, FX & 90D runway.`,
          ctaLabel: 'Open KESAFOR Treasury',
          ctaPath: '/kesafor',
        }
      case 'APClerk':
        return {
          title: 'Accounts Payable Operations Focus',
          summary: `${state.supplierInvoices.filter((i) => i.status !== 'Paid').length} open vendor bill(s) • Capture invoices & schedule runs.`,
          ctaLabel: 'Manage Payables',
          ctaPath: '/ap',
        }
      case 'ARClerk':
        return {
          title: 'Accounts Receivable & Collections Focus',
          summary: `${state.customerInvoices.filter((i) => i.status === 'Overdue').length} overdue customer invoice(s) • Record & allocate receipts.`,
          ctaLabel: 'Manage Receivables',
          ctaPath: '/ar',
        }
      case 'Auditor':
        return {
          title: 'Internal Audit & Compliance (Read-Only)',
          summary: `${state.auditTrail.length} immutable audit events • Posting & payment actions restricted.`,
          ctaLabel: 'Inspect Audit Trail',
          ctaPath: '/governance',
        }
      default:
        return {
          title: 'Executive CFO Financial Overview',
          summary: `Unlimited approval authority • Consolidated multi-entity P&L, cash & governance oversight.`,
          ctaLabel: 'Consolidated Statements',
          ctaPath: '/reporting',
        }
    }
  }, [activeUser.role, pendingApprovals, state.bankAccounts.length, state.supplierInvoices, state.customerInvoices, state.auditTrail.length])

  const cur = state.displayCurrency
  const conv = (cents: number, from: CurrencyCode = 'USD') => convertCents(cents, from, cur)

  const cashPos = useMemo(
    () =>
      computeCashPosition(
        state.bankAccounts,
        state.customerInvoices,
        state.supplierInvoices,
        cur,
      ),
    [state.bankAccounts, state.customerInvoices, state.supplierInvoices, cur],
  )

  const stmts = useMemo(() => computeFinancialStatements(state.accounts), [state.accounts])
  const treasuryForecast30 = useMemo(
    () =>
      generateTreasuryForecast(
        cashPos,
        30,
        'Base',
        state.customerInvoices,
        state.supplierInvoices,
      ),
    [cashPos, state.customerInvoices, state.supplierInvoices],
  )
  const highTreasuryAlerts = useMemo(
    () =>
      computeTreasuryAlerts(
        cashPos,
        treasuryForecast30,
        state.bankAccounts,
        state.supplierInvoices,
        state.bankTransactions,
        cur,
      ).filter((a) => a.severity === 'High'),
    [cashPos, treasuryForecast30, state.bankAccounts, state.supplierInvoices, state.bankTransactions, cur],
  )

  const cashFlowChartData = useMemo(() => {
    const scale = dateRange === 'MTD' ? 0.45 : dateRange === 'QTD' ? 1 : 2.8
    const decBankInflowsCents = state.bankTransactions
      .filter((t) => t.date.startsWith('2026-12') && t.amountCents > 0)
      .reduce((sum, t) => sum + conv(t.amountCents, 'USD'), 0)
    const decBankOutflowsCents = state.bankTransactions
      .filter((t) => t.date.startsWith('2026-12') && t.amountCents < 0)
      .reduce((sum, t) => sum + conv(Math.abs(t.amountCents), 'USD'), 0)
    const decPaymentInflowsCents = state.payments
      .filter((p) => p.date.startsWith('2026-12') && p.direction === 'Inbound')
      .reduce((sum, p) => sum + conv(p.amountCents, p.currency), 0)
    const decPaymentOutflowsCents = state.payments
      .filter((p) => p.date.startsWith('2026-12') && p.direction === 'Outbound')
      .reduce((sum, p) => sum + conv(p.amountCents, p.currency), 0)

    const historical = [
      { month: 'Jul', inflow: 420000, outflow: 310000 },
      { month: 'Aug', inflow: 485000, outflow: 340000 },
      { month: 'Sep', inflow: 510000, outflow: 365000 },
      { month: 'Oct', inflow: 560000, outflow: 390000 },
      { month: 'Nov', inflow: 1120000, outflow: 897000 },
    ].map((b) => ({
      month: b.month,
      inflow: Math.round(fromCents(conv(Math.round(b.inflow * 100 * scale)))),
      outflow: Math.round(fromCents(conv(Math.round(b.outflow * 100 * scale)))),
    }))

    const decBaseInflowCents = conv(Math.round(680000 * 100 * (dateRange === 'YTD' ? 1 : scale)))
    const decBaseOutflowCents = conv(Math.round(430000 * 100 * (dateRange === 'YTD' ? 1 : scale)))
    historical.push({
      month: 'Dec',
      inflow: Math.round(fromCents(decBaseInflowCents + decBankInflowsCents + decPaymentInflowsCents)),
      outflow: Math.round(fromCents(decBaseOutflowCents + decBankOutflowsCents + decPaymentOutflowsCents)),
    })

    return historical
  }, [dateRange, cur, state.bankTransactions, state.payments])

  const revExpChartData = useMemo(() => {
    return [
      {
        name: 'SaaS Rev',
        amount: Math.round(fromCents(conv(stmts.revenueAccounts[0]?.balanceCents ?? 0))),
      },
      {
        name: 'Advisory',
        amount: Math.round(fromCents(conv(stmts.revenueAccounts[1]?.balanceCents ?? 0))),
      },
      {
        name: 'Cloud COGS',
        amount: Math.round(fromCents(conv(stmts.expenseAccounts[0]?.balanceCents ?? 0))),
      },
      {
        name: 'Payroll',
        amount: Math.round(fromCents(conv(stmts.expenseAccounts[1]?.balanceCents ?? 0))),
      },
      {
        name: 'OpEx & Legal',
        amount: Math.round(
          fromCents(
            conv(
              (stmts.expenseAccounts[2]?.balanceCents ?? 0) +
                (stmts.expenseAccounts[3]?.balanceCents ?? 0) +
                (stmts.expenseAccounts[4]?.balanceCents ?? 0),
            ),
          ),
        ),
      },
    ]
  }, [stmts, cur])

  const upcomingPayables = useMemo(
    () =>
      state.supplierInvoices
        .filter((i) => !i.isCreditNote && i.status !== 'Paid')
        .slice(0, 4),
    [state.supplierInvoices],
  )

  const recentJournals = useMemo(() => state.journalEntries.slice(0, 5), [state.journalEntries])

  const activeRecommendations = useMemo(
    () => state.aiRecommendations.filter((r) => r.status === 'PendingReview').slice(0, 3),
    [state.aiRecommendations],
  )

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">Reporting Horizon:</span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {(['MTD', 'QTD', 'YTD'] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDateRange(range)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  dateRange === range
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {range}
              </button>
            ))}
          </div>
          <span className="hidden items-center gap-1 text-slate-400 sm:inline-flex">
            <Calendar className="h-3.5 w-3.5" /> FY 2026 • As of Dec 7, 2026
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap text-xs text-slate-500">Currency:</span>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800">
            <Coins className="h-3.5 w-3.5 text-emerald-600" />
            <select
              value={cur}
              onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
              aria-label="Display currency"
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c} className="dark:bg-slate-900">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => navigate('/kesafor')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0A1628] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-800"
          >
            <Landmark className="h-3.5 w-3.5" /> KESAFOR Ai
          </button>
        </div>
      </div>

      {/* Governance & Close Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-100/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => navigate('/governance')} className="hover:underline">
            Pending Approvals: <strong>{state.approvals.filter((a) => a.status === 'Pending' || a.status === 'UnderReview').length}</strong>
          </button>
          <button type="button" onClick={() => navigate('/reporting')} className="hover:underline">
            Dec Close Progress: <strong>{Math.round((state.closeChecklist.filter((c) => c.completed).length / Math.max(1, state.closeChecklist.length)) * 100)}%</strong>
          </button>
          <button type="button" onClick={() => navigate('/governance')} className="hover:underline">
            Entities: <strong>{state.companies.length} Consolidated</strong>
          </button>
          <button type="button" onClick={() => navigate('/governance')} className="hover:underline">
            Open Audit Cases: <strong>{state.reviewCases.filter((r) => r.status === 'Open' || r.status === 'UnderReview').length}</strong>
          </button>
          <button type="button" onClick={() => navigate('/pos/analytics')} className="hover:underline">
            Retail POS Sales: <strong>{formatMoney(conv(posSalesTotalCents), cur)}</strong>
          </button>
        </div>
        <button type="button" onClick={() => navigate('/reporting')} className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
          Consolidated Reports →
        </button>
      </div>

      {/* Active Role Perspective Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/70 bg-gradient-to-r from-emerald-50/80 via-white to-slate-50 px-4 py-3 text-xs dark:border-emerald-900/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="emerald">{activeUser.role}</Badge>
          <div>
            <span className="font-semibold text-slate-900 dark:text-white">{roleFocus.title}: </span>
            <span className="text-slate-600 dark:text-slate-300">{roleFocus.summary}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate(roleFocus.ctaPath)}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
        >
          {roleFocus.ctaLabel} <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent="navy"
          label="Consolidated Cash & Bank"
          value={formatMoney(cashPos.totalCashCents, cur)}
          subtext={`30D Forecast: ${formatMoney(treasuryForecast30.endingCashCents, cur, { compact: true })} • ${state.bankAccounts.length} banks`}
          trend={highTreasuryAlerts.length > 0 ? `${highTreasuryAlerts.length} Alert(s)` : `${treasuryForecast30.runwayDays}d Runway`}
          trendPositive={highTreasuryAlerts.length === 0}
          icon={<Landmark className="h-4 w-4" />}
          onClick={() => navigate('/kesafor')}
        />
        <KpiCard
          accent="emerald"
          label="Net Income (Ledger)"
          value={formatMoney(conv(stmts.netIncomeCents), cur)}
          subtext={`Rev ${formatMoney(conv(stmts.totalRevenueCents), cur, { compact: true })} • Exp ${formatMoney(conv(stmts.totalExpenseCents), cur, { compact: true })}`}
          trend={
            stmts.totalRevenueCents > 0
              ? `${((stmts.netIncomeCents / stmts.totalRevenueCents) * 100).toFixed(1)}% Margin`
              : '0.0% Margin'
          }
          trendPositive={stmts.netIncomeCents >= 0}
          icon={<TrendingUp className="h-4 w-4" />}
          onClick={() => navigate('/reporting')}
        />
        <KpiCard
          label="Total Assets / Liabilities"
          value={formatMoney(conv(stmts.totalAssetsCents), cur, { compact: true })}
          subtext={`Liabilities: ${formatMoney(conv(stmts.totalLiabilitiesCents), cur, { compact: true })}`}
          trend={stmts.balanceSheetBalanced ? 'BS Tied' : 'Check BS'}
          trendPositive={stmts.balanceSheetBalanced}
          icon={<Scale className="h-4 w-4" />}
          onClick={() => navigate('/gl')}
        />
        <KpiCard
          label="Open AR / Open AP"
          value={formatMoney(cashPos.projected30DayInflowCents, cur)}
          subtext={`Payables due: ${formatMoney(cashPos.projected30DayOutflowCents, cur)}`}
          trend={`Net +${formatMoney(subCents(cashPos.projected30DayInflowCents, cashPos.projected30DayOutflowCents), cur, { compact: true })}`}
          trendPositive
          icon={<Wallet className="h-4 w-4" />}
          onClick={() => navigate(activeUser.role === 'APClerk' ? '/ap' : '/ar')}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Cash Flow Trend (Inflows vs. Outflows)"
          subtitle={`Consolidated cash velocity in ${cur} (${dateRange})`}
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashFlowChartData}>
                <defs>
                  <linearGradient id="inflowGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="outflowGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f172a" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0f172a" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="inflow"
                  name={`Inflows (${cur})`}
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#inflowGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="outflow"
                  name={`Outflows (${cur})`}
                  stroke="#334155"
                  strokeWidth={2}
                  fill="url(#outflowGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Revenue & Expense Breakdown"
          subtitle={`Ledger totals converted to ${cur}`}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revExpChartData} layout="vertical" margin={{ left: 10, right: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey="name" width={85} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="amount" name={`Amount (${cur})`} fill="#0d9488" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Bottom Grid: AI Insights, Obligations, Recent Journals */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* AI Insights */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-600" /> AI Financial Insights
            </span>
          }
          subtitle="Explainable recommendations requiring human review"
          action={
            <button
              type="button"
              onClick={() => navigate('/ai')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
            >
              Workspace <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="space-y-3">
            {activeRecommendations.length === 0 ? (
              <p className="text-xs text-slate-500">All AI recommendations have been reviewed.</p>
            ) : (
              activeRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="emerald">{rec.category}</Badge>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {rec.confidence}% confidence
                    </span>
                  </div>
                  <h3 className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {rec.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                    {rec.explanation}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {rec.impactLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => actOnAIRecommendation(rec.id)}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                    >
                      {rec.proposedActionLabel}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Upcoming Payment Obligations */}
        <Card
          title="Upcoming Payment Obligations"
          subtitle="Open supplier invoices & scheduled disbursements"
          action={
            <button
              type="button"
              onClick={() => navigate('/ap')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
            >
              Payables <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingPayables.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {inv.supplierName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {inv.invoiceNumber} • Due {inv.dueDate}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {formatMoney(conv(subCents(inv.totalCents, inv.paidCents), inv.currency), cur)}
                  </div>
                  <Badge variant={statusVariant(inv.status)} className="mt-1">
                    {inv.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Recent General Ledger Entries */}
        <Card
          title="Recent Ledger Activity"
          subtitle="Latest posted, pending, and draft journals"
          action={
            <button
              type="button"
              onClick={() => navigate('/gl')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
            >
              Ledger <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentJournals.map((je) => (
              <div key={je.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {je.entryNumber}
                    </span>
                    <Badge variant={statusVariant(je.status)}>{je.status}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{je.memo}</p>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {formatMoney(conv(je.totalDebitCents), cur)}
                  </div>
                  <div className="text-[11px] text-slate-400">{je.date}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
