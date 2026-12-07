import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { usePlatform } from '../../store/PlatformContext'
import type {
  CashPosition,
  TreasuryForecast,
  TreasuryHorizonDays,
} from '../../types/financial'
import { formatMoney, fromCents, subCents } from '../../utils/money'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

const HORIZONS: Array<{ days: TreasuryHorizonDays; label: string }> = [
  { days: 7, label: '7 Days (Daily)' },
  { days: 30, label: '30 Days' },
  { days: 90, label: '90 Days' },
  { days: 365, label: '12 Months' },
]

export function KesaforForecastTab({
  cashPos,
  horizon,
  setHorizon,
  forecast,
}: {
  cashPos: CashPosition
  horizon: TreasuryHorizonDays
  setHorizon: (h: TreasuryHorizonDays) => void
  forecast: TreasuryForecast
}) {
  const { state } = usePlatform()
  const cur = state.displayCurrency

  const chartData = useMemo(
    () =>
      forecast.points.map((p) => ({
        label: p.label,
        closing: Math.round(fromCents(p.closingCents)),
        inflow: Math.round(fromCents(p.inflowCents)),
        outflow: Math.round(fromCents(p.outflowCents)),
      })),
    [forecast],
  )

  return (
    <div className="space-y-6">
      <Card
        title="Multi-Horizon Cash Flow Forecast (AP/AR + Recurring)"
        subtitle={`Derived from open AR due dates, AP obligations & recurring run-rate (${forecast.scenarioName})`}
        action={
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
            {HORIZONS.map((h) => (
              <button
                key={h.days}
                type="button"
                onClick={() => setHorizon(h.days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  horizon === h.days
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
          <div>
            <span className="text-slate-500">Opening Cash</span>
            <div className="mt-0.5 font-mono-num text-sm font-bold">{formatMoney(cashPos.totalCashCents, cur)}</div>
          </div>
          <div>
            <span className="text-slate-500">Projected Inflows</span>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-600">+{formatMoney(forecast.totalInflowCents, cur)}</div>
          </div>
          <div>
            <span className="text-slate-500">Projected Outflows</span>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-rose-600">-{formatMoney(forecast.totalOutflowCents, cur)}</div>
          </div>
          <div>
            <span className="text-slate-500">Projected Ending Cash</span>
            <div className="mt-0.5 font-mono-num text-sm font-bold">{formatMoney(forecast.endingCashCents, cur)}</div>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <ReferenceLine y={1500000} stroke="#e11d48" strokeDasharray="4 4" label="Min Buffer ($1.5M)" />
              <Area
                type="monotone"
                dataKey="closing"
                name={`Closing Cash (${cur})`}
                stroke="#059669"
                strokeWidth={2.5}
                fill="#10b981"
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Bucketed Forecast Table & Forecast vs Actual */}
      <Card
        title="Period-by-Period Cash Schedule & Forecast Assumptions"
        subtitle="Includes $16K/day recurring revenue and $14K/day recurring payroll/cloud baseline"
        action={<Badge variant="sky">Non-Mutating Forecast</Badge>}
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Horizon</th>
                <th className="px-4 py-3">Target Date</th>
                <th className="px-4 py-3 text-right">Opening</th>
                <th className="px-4 py-3 text-right">Inflows</th>
                <th className="px-4 py-3 text-right">Outflows</th>
                <th className="px-4 py-3 text-right">Net</th>
                <th className="px-5 py-3 text-right">Closing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {forecast.points.map((pt) => {
                const net = subCents(pt.inflowCents, pt.outflowCents)
                return (
                  <tr key={pt.label}>
                    <td className="px-5 py-3 font-semibold">{pt.label}</td>
                    <td className="px-4 py-3 text-slate-500">{pt.date}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(pt.openingCents, cur)}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-emerald-600">+{formatMoney(pt.inflowCents, cur)}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-rose-600">-{formatMoney(pt.outflowCents, cur)}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(net, cur, { showSign: true })}</td>
                    <td className="px-5 py-3 text-right font-mono-num font-bold">{formatMoney(pt.closingCents, cur)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
