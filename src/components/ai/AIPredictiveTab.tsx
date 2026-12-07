import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowUpRight } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { generatePredictiveProjections } from '../../services/aiIntelligenceEngine'
import { formatMoney, fromCents, subCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'

export function AIPredictiveTab() {
  const { state } = usePlatform()
  const navigate = useNavigate()
  const cur = state.displayCurrency

  const predictive = useMemo(() => generatePredictiveProjections(state), [state])

  const chartData = useMemo(
    () =>
      predictive.points.map((p) => ({
        period: p.period,
        revenue: Math.round(fromCents(p.predictedRevenueCents)),
        expense: Math.round(fromCents(p.predictedExpenseCents)),
        netIncome: Math.round(fromCents(p.predictedNetIncomeCents)),
      })),
    [predictive],
  )

  const openAP = state.supplierInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Rejected')
  const openAR = state.customerInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Draft')

  return (
    <div className="space-y-6">
      <Card
        title="Predictive Financial Intelligence (Revenue, Expense & Net Income)"
        subtitle={`Illustrative projections (${predictive.confidencePct}% model confidence) — linked with KESAFOR 90D cash forecast`}
        action={<Badge variant="amber">Illustrative Forecast</Badge>}
      >
        <div className="mb-4 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          {predictive.assumptions.map((a, i) => (
            <div key={i}>• {a}</div>
          ))}
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="revenue" name={`Revenue (${cur})`} fill="#059669" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" name={`Expenses (${cur})`} fill="#334155" radius={[4, 4, 0, 0]} />
              <Bar dataKey="netIncome" name={`Net Income (${cur})`} fill="#0d9488" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* AP & AR Intelligence */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="AP Intelligence & Payment Prioritization"
          subtitle="Due date & overdue prioritization linked to Accounts Payable"
          action={
            <button type="button" onClick={() => navigate('/ap')} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
              Accounts Payable <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {openAP.map((i) => (
              <div key={i.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{i.supplierName} ({i.invoiceNumber})</span>
                    <Badge variant={statusVariant(i.status)}>{i.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Due {i.dueDate} • {i.status === 'Overdue' ? 'Priority 1: Clear overdue balance' : 'Schedule before due date'}
                  </div>
                </div>
                <span className="font-mono-num font-bold">{formatMoney(subCents(i.totalCents, i.paidCents), i.currency)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card
          title="AR Intelligence & Collection Risks"
          subtitle="Customer collection priority & delay risk linked to Accounts Receivable"
          action={
            <button type="button" onClick={() => navigate('/ar')} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
              Accounts Receivable <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {openAR.map((i) => (
              <div key={i.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{i.customerName} ({i.invoiceNumber})</span>
                    <Badge variant={statusVariant(i.status)}>{i.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Due {i.dueDate} • {i.status === 'Overdue' ? 'High collection risk — dispatch executive follow-up' : 'On schedule'}
                  </div>
                </div>
                <span className="font-mono-num font-bold">{formatMoney(subCents(i.totalCents, i.receivedCents), i.currency)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
