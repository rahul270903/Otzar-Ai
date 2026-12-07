import { useMemo, useState } from 'react'
import { AlertTriangle, Coins } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { computeFXExposure } from '../../services/accountingEngine'
import { formatMoney } from '../../utils/money'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export function KesaforFXTab() {
  const { state } = usePlatform()
  const baseCur = state.displayCurrency
  const [shockPct, setShockPct] = useState<'0' | '5' | '-5' | '10'>('5')

  const exposureRows = useMemo(
    () =>
      computeFXExposure(
        state.bankAccounts,
        state.customerInvoices,
        state.supplierInvoices,
        baseCur,
      ),
    [state.bankAccounts, state.customerInvoices, state.supplierInvoices, baseCur],
  )

  const shockFactor = Number(shockPct) / 100

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-amber-600" />
          <span>
            <strong>Simulated FX Rates:</strong> Conversion rates relative to {baseCur} are demonstration estimates, not live market quotes.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span>FX Sensitivity Shock:</span>
          <select
            value={shockPct}
            onChange={(e) => setShockPct(e.target.value as '0' | '5' | '-5' | '10')}
            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold dark:border-amber-800 dark:bg-slate-900"
          >
            <option value="5">+5% Appreciation</option>
            <option value="-5">-5% Depreciation</option>
            <option value="10">+10% Stress</option>
            <option value="0">0% Baseline</option>
          </select>
        </div>
      </div>

      <Card title={`Multi-Currency Exposure & Unrealized FX Sensitivity (Base: ${baseCur})`} noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3.5">Currency</th>
                <th className="px-4 py-3.5 text-right">Sim Rate → {baseCur}</th>
                <th className="px-4 py-3.5 text-right">Cash (Native)</th>
                <th className="px-4 py-3.5 text-right">Open AR (Native)</th>
                <th className="px-4 py-3.5 text-right">Open AP (Native)</th>
                <th className="px-4 py-3.5 text-right">Net Base ({baseCur})</th>
                <th className="px-5 py-3.5 text-right">FX Shock ({shockPct}%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {exposureRows.map((row) => {
                const shockCents =
                  row.currency === baseCur ? 0 : Math.round(row.netBaseCents * shockFactor)
                return (
                  <tr key={row.currency}>
                    <td className="px-5 py-3.5 font-semibold">
                      <Badge variant={row.currency === baseCur ? 'emerald' : 'sky'}>{row.currency}</Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num">{row.rateToBase.toFixed(4)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(row.cashNativeCents, row.currency)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-emerald-600">{formatMoney(row.arNativeCents, row.currency)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-rose-600">{formatMoney(row.apNativeCents, row.currency)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num font-bold">{formatMoney(row.netBaseCents, baseCur)}</td>
                    <td className={`px-5 py-3.5 text-right font-mono-num font-semibold ${shockCents >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {row.currency === baseCur ? 'Base' : formatMoney(shockCents, baseCur, { showSign: true })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Foreign Currency Risk Alerts">
        <div className="space-y-2 text-xs">
          {exposureRows
            .filter((r) => r.currency !== baseCur && r.netBaseCents > 0)
            .map((r) => (
              <div key={r.currency} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span>
                    Unhedged <strong>{r.currency}</strong> net exposure of{' '}
                    <strong className="font-mono-num">{formatMoney(r.netNativeCents, r.currency)}</strong> ({formatMoney(r.netBaseCents, baseCur)} eq.)
                  </span>
                </div>
                <Badge variant="amber">Monitor</Badge>
              </div>
            ))}
        </div>
      </Card>
    </div>
  )
}
