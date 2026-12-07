import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Landmark,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type {
  CashPosition,
  TreasuryAlert,
  TreasuryForecast,
} from '../../types/financial'
import { convertCents, formatMoney, fromCents, subCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card, KpiCard } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function KesaforOverviewTab({
  cashPos,
  forecast,
  alerts,
}: {
  cashPos: CashPosition
  forecast: TreasuryForecast
  alerts: TreasuryAlert[]
}) {
  const { state } = usePlatform()
  const cur = state.displayCurrency
  const [selectedBankId, setSelectedBankId] = useState<string | null>(null)

  const availableCash = cashPos.operatingCashCents + cashPos.reserveCashCents
  const restrictedCash = cashPos.restrictedCashCents
  const netCashFlow = subCents(cashPos.projected30DayInflowCents, cashPos.projected30DayOutflowCents)
  const surplusOrDeficit = subCents(forecast.endingCashCents, 150_000_000)

  const bankChartData = useMemo(
    () =>
      state.bankAccounts.map((b) => ({
        name: b.name.split(' ').slice(0, 2).join(' '),
        balance: Math.round(fromCents(convertCents(b.bankBalanceCents, b.currency, cur))),
      })),
    [state.bankAccounts, cur],
  )

  const selectedBank = state.bankAccounts.find((b) => b.id === selectedBankId)
  const selectedBankTxs = useMemo(
    () => state.bankTransactions.filter((t) => t.bankAccountId === selectedBankId),
    [state.bankTransactions, selectedBankId],
  )

  return (
    <div className="space-y-6">
      {/* 8 Treasury KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent="navy"
          label="Total Cash Position"
          value={formatMoney(cashPos.totalCashCents, cur)}
          subtext={`${state.bankAccounts.length} bank accounts (Simulated)`}
          icon={<Landmark className="h-4 w-4" />}
        />
        <KpiCard
          label="Available vs. Restricted"
          value={formatMoney(availableCash, cur)}
          subtext={`Restricted/Payroll: ${formatMoney(restrictedCash, cur)}`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          label="Net 30D Cash Flow"
          value={formatMoney(netCashFlow, cur, { showSign: true })}
          subtext={`In ${formatMoney(cashPos.projected30DayInflowCents, cur, { compact: true })} • Out ${formatMoney(cashPos.projected30DayOutflowCents, cur, { compact: true })}`}
          trend={netCashFlow >= 0 ? 'Positive' : 'Net Burn'}
          trendPositive={netCashFlow >= 0}
          icon={netCashFlow >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
        />
        <KpiCard
          accent={surplusOrDeficit >= 0 ? 'emerald' : 'default'}
          label="30D Surplus / (Deficit) vs Floor"
          value={formatMoney(surplusOrDeficit, cur, { showSign: true })}
          subtext={`Ending 30D: ${formatMoney(forecast.endingCashCents, cur, { compact: true })}`}
          trend={forecast.liquidityGapCents > 0 ? 'Gap Alert' : 'Above $1.5M Floor'}
          trendPositive={forecast.liquidityGapCents === 0}
        />
      </div>

      {/* Visualizations + Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Consolidated Bank Distribution"
          subtitle={`Balances converted to ${cur} (Simulated FX) — click any bank row below to drill down`}
          className="lg:col-span-2"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bankChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="balance" name={`Balance (${cur})`} fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title={
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-500" /> Treasury Alerts ({alerts.length})
            </span>
          }
          subtitle="Live liquidity, concentration & anomaly signals"
        >
          <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">All treasury indicators within policy thresholds.</p>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={statusVariant(a.severity)}>{a.severity}</Badge>
                    <span className="text-[10px] font-semibold uppercase text-slate-400">{a.category}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span>{a.title}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{a.detail}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Bank Account Drilldown Table */}
      <Card
        title="Bank Account Liquidity & GL Tie-Out"
        subtitle="Click any bank account to inspect underlying bank transactions"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Account</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3 text-right">Native Balance</th>
                <th className="px-5 py-3 text-right">Converted ({cur})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.bankAccounts.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => setSelectedBankId(b.id)}
                  className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{b.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {b.bankName} • {b.accountNumberMasked} • {b.routingOrSwift}
                    </div>
                  </td>
                  <td className="px-4 py-3.5"><Badge variant="neutral">{b.accountType}</Badge></td>
                  <td className="px-4 py-3.5 font-mono-num">{b.currency}</td>
                  <td className="px-4 py-3.5 text-right font-mono-num font-semibold">
                    {formatMoney(b.bankBalanceCents, b.currency)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                    {formatMoney(convertCents(b.bankBalanceCents, b.currency, cur), cur)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Bank Account Drill-Down Modal */}
      <Modal
        open={!!selectedBank}
        onClose={() => setSelectedBankId(null)}
        title={selectedBank ? `${selectedBank.name} — Account Activity` : ''}
        subtitle={selectedBank ? `${selectedBank.bankName} (${selectedBank.currency}) • Simulated Feed` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedBank && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Bank Balance: <strong className="font-mono-num">{formatMoney(selectedBank.bankBalanceCents, selectedBank.currency)}</strong></div>
              <div>GL Ledger Balance: <strong className="font-mono-num">{formatMoney(selectedBank.ledgerBalanceCents, selectedBank.currency)}</strong></div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {selectedBankTxs.length === 0 ? (
                <p className="py-4 text-center text-slate-500">No bank transactions recorded.</p>
              ) : (
                selectedBankTxs.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-medium">{tx.description}</div>
                      <div className="text-[11px] text-slate-500">{tx.date} • {tx.reference}</div>
                    </div>
                    <span className={`font-mono-num font-semibold ${tx.amountCents >= 0 ? 'text-emerald-600' : 'text-slate-900 dark:text-slate-100'}`}>
                      {formatMoney(tx.amountCents, selectedBank.currency, { showSign: true })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
