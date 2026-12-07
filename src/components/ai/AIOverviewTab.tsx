import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertOctagon,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  Printer,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import {
  detectExtendedAnomalies,
  generateExecutiveSummaryReport,
} from '../../services/aiIntelligenceEngine'
import { detectDuplicateSupplierInvoices } from '../../services/accountingEngine'
import { addCents, formatMoney } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card, KpiCard } from '../ui/Card'

export function AIOverviewTab() {
  const { state, actOnAIRecommendation, dismissAIRecommendation, notify } = usePlatform()
  const { posState } = usePos()
  const navigate = useNavigate()

  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [minConf, setMinConf] = useState('0')

  const anomalies = useMemo(() => detectExtendedAnomalies(state, posState), [state, posState])
  const duplicates = useMemo(() => detectDuplicateSupplierInvoices(state.supplierInvoices), [state.supplierInvoices])
  const unmatchedRecon = useMemo(
    () => state.bankTransactions.filter((t) => t.status === 'Unmatched' && t.suggestedMatchId).length,
    [state.bankTransactions],
  )
  const pendingRecs = state.aiRecommendations.filter((r) => r.status === 'PendingReview')
  const totalImpactCents = addCents(...pendingRecs.map((r) => r.impactCents ?? 0))

  const filteredRecs = useMemo(
    () =>
      state.aiRecommendations.filter((r) => {
        if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false
        if (r.confidence < Number(minConf)) return false
        return true
      }),
    [state.aiRecommendations, categoryFilter, statusFilter, minConf],
  )

  const execSummary = useMemo(() => generateExecutiveSummaryReport(state), [state])

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent="navy"
          label="AI Insights & Pending"
          value={`${state.aiRecommendations.length} / ${pendingRecs.length}`}
          subtext="Total generated / Pending review"
          icon={<Sparkles className="h-4 w-4" />}
          onClick={() => {
            setCategoryFilter('ALL')
            setStatusFilter('PendingReview')
          }}
        />
        <KpiCard
          label="High-Priority Anomalies"
          value={String(anomalies.filter((a) => a.severity === 'Critical' || a.severity === 'High').length)}
          subtext={`${duplicates.length} duplicate bill pattern(s)`}
          trend={anomalies.length > 0 ? 'Review Needed' : 'Clear'}
          trendPositive={anomalies.length === 0}
          icon={<AlertOctagon className="h-4 w-4" />}
          onClick={() => {
            setCategoryFilter('Anomaly')
            setStatusFilter('ALL')
          }}
        />
        <KpiCard
          label="Reconciliation & Approvals"
          value={`${unmatchedRecon} / ${state.approvals.filter((a) => a.status === 'Pending').length}`}
          subtext="Suggested matches / Pending approvals"
          onClick={() => navigate('/governance')}
        />
        <KpiCard
          accent="emerald"
          label="Estimated Financial Impact"
          value={formatMoney(totalImpactCents, state.displayCurrency, { compact: true })}
          subtext="Across active AI recommendations"
          onClick={() => navigate('/kesafor')}
        />
      </div>

      {/* Recommendations Queue */}
      <Card
        title="Explainable AI Recommendations"
        subtitle="Filter by category, status, or confidence — every insight links to its source module"
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
              <option value="ALL">All Categories</option>
              <option value="Anomaly">Anomaly</option>
              <option value="Liquidity">Liquidity</option>
              <option value="Reconciliation">Reconciliation</option>
              <option value="Receivables">Receivables</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
              <option value="ALL">All Statuses</option>
              <option value="PendingReview">Pending Review</option>
              <option value="Approved">Approved</option>
              <option value="Executed">Executed</option>
              <option value="Dismissed">Dismissed</option>
            </select>
            <select value={minConf} onChange={(e) => setMinConf(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
              <option value="0">Any Confidence</option>
              <option value="85">85%+ Confidence</option>
              <option value="90">90%+ Confidence</option>
            </select>
          </div>
        }
      >
        <div className="space-y-4">
          {filteredRecs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No AI recommendations match the current filter.</p>
          ) : (
            filteredRecs.map((rec) => {
              const targetRoute =
                rec.category === 'Liquidity'
                  ? '/kesafor'
                  : rec.category === 'Reconciliation'
                    ? '/banking'
                    : rec.category === 'Receivables'
                      ? '/ar'
                      : '/governance'
              return (
                <div key={rec.id} className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="emerald">{rec.category}</Badge>
                        <Badge variant={statusVariant(rec.status)}>{rec.status}</Badge>
                        <span className="text-[11px] font-semibold text-slate-500">
                          <Bot className="mr-1 inline h-3 w-3" />Confidence: {rec.confidence}%
                        </span>
                        {rec.requiresApproval && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600">
                            <ShieldAlert className="h-3 w-3" /> Approval Required
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold">{rec.title}</h3>
                      <p className="text-slate-600 dark:text-slate-400">{rec.explanation}</p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {rec.supportingRefs.map((ref) => (
                          <span key={ref.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-800">
                            Ref: {ref.label}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => navigate(targetRoute)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700"
                        >
                          Open Source Module <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">{rec.impactLabel}</span>
                      {rec.status === 'PendingReview' && (
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => dismissAIRecommendation(rec.id)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium dark:border-slate-700">
                            <X className="h-3.5 w-3.5" /> Dismiss
                          </button>
                          <button type="button" onClick={() => actOnAIRecommendation(rec.id)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white">
                            <Check className="h-3.5 w-3.5" /> {rec.proposedActionLabel}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </Card>

      {/* AI Executive Financial Summary */}
      <Card
        title="AI-Generated Executive Financial Summary"
        subtitle="Generated deterministically from live GL, KESAFOR, AP/AR, and Governance data"
        action={
          <div className="no-print flex gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(execSummary).catch(() => {})
                notify({ type: 'info', title: 'Executive summary copied' })
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        }
      >
        <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-mono-num text-xs leading-relaxed text-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
          {execSummary}
        </pre>
      </Card>
    </div>
  )
}
