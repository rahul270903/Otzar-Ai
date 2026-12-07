import { Bot, Check, ShieldAlert, Sparkles, X } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { CashPosition, TreasuryForecast } from '../../types/financial'
import { formatMoney } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'

export function KesaforIntelligenceTab({
  cashPos,
  forecast,
  onNavigateTab,
}: {
  cashPos: CashPosition
  forecast: TreasuryForecast
  onNavigateTab: (tab: 'scenarios' | 'transfers' | 'calendar') => void
}) {
  const { state, actOnAIRecommendation, dismissAIRecommendation } = usePlatform()
  const cur = state.displayCurrency

  const treasuryRecs = state.aiRecommendations.filter(
    (r) =>
      r.category === 'Liquidity' ||
      r.category === 'Anomaly' ||
      r.category === 'Receivables',
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-600" />
          <span>
            <strong>KESAFOR Ai Intelligence (Simulated Rule-Based AI):</strong> Recommendations are explainable and require human approval before execution.
          </span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onNavigateTab('scenarios')} className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300">
            Open Scenarios
          </button>
          <button type="button" onClick={() => onNavigateTab('transfers')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white">
            Propose Transfer
          </button>
        </div>
      </div>

      {/* Intelligence Pillars */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
        <Card title="Liquidity Intelligence" subtitle="Cash redeployment & buffer monitoring">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Operating cash ({formatMoney(cashPos.operatingCashCents, cur)}) covers near-term AP obligations by{' '}
            <strong>
              {cashPos.projected30DayOutflowCents > 0
                ? `${(cashPos.operatingCashCents / cashPos.projected30DayOutflowCents).toFixed(1)}x`
                : '10x+'}
            </strong>
            . Excess liquidity above the $1.50M operating floor can be swept to Citi Treasury Reserve.
          </p>
        </Card>

        <Card title="Payment Intelligence" subtitle="Timing & anomaly checks">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Detected{' '}
            <strong>{state.bankTransactions.filter((t) => t.status === 'Flagged').length}</strong> flagged
            outbound wire(s) and{' '}
            <strong>{state.supplierInvoices.filter((i) => i.status === 'Overdue').length}</strong> overdue vendor
            obligation(s) requiring priority scheduling.
          </p>
        </Card>

        <Card title="Forecast Intelligence" subtitle="Drivers & confidence">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            {forecast.horizonDays}-day {forecast.scenarioName} projects ending cash of{' '}
            <strong>{formatMoney(forecast.endingCashCents, cur)}</strong>. Primary sensitivity: customer collection timing
            on open AR ({formatMoney(cashPos.projected30DayInflowCents, cur)}).
          </p>
        </Card>
      </div>

      {/* Recommendations Queue */}
      <Card title="KESAFOR Treasury Recommendations" subtitle="Review, approve, or dismiss proposed actions">
        <div className="space-y-4">
          {treasuryRecs.map((rec) => (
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
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">{rec.impactLabel}</span>
                  {rec.status === 'PendingReview' && (
                    <div className="flex gap-2">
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
          ))}
        </div>
      </Card>
    </div>
  )
}
